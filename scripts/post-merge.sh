#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

SKIP_INSTALL=0; SKIP_DB=0; DRY_RUN=0; VERBOSE=0; ASSUME_YES=0; FROZEN=1
DB_FILTER="db"; DB_SCRIPT="push"; RETRIES=5

# ---------- output helpers ----------
if [[ -t 1 ]]; then
  RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; CYAN=$'\033[36m'
  BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  RED=""; GREEN=""; YELLOW=""; CYAN=""; BOLD=""; RESET=""
fi
info() { printf '%s==>%s %s\n' "$CYAN$BOLD" "$RESET" "$*"; }
ok()   { printf '%s ✔%s  %s\n' "$GREEN$BOLD" "$RESET" "$*"; }
warn() { printf '%swarn:%s %s\n' "$YELLOW$BOLD" "$RESET" "$*" >&2; }
err()  { printf '%serror:%s %s\n' "$RED$BOLD" "$RESET" "$*" >&2; }
die()  { err "$*"; exit 1; }
usage() { sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# ---------- arguments ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-install) SKIP_INSTALL=1 ;;
    --skip-db)      SKIP_DB=1 ;;
    --db-filter)    DB_FILTER="${2:?--db-filter needs a value}"; shift ;;
    --db-script)    DB_SCRIPT="${2:?--db-script needs a value}"; shift ;;
    --retries)      RETRIES="${2:?--retries needs a value}"; shift ;;
    --yes|-y)       ASSUME_YES=1 ;;
    --no-frozen)    FROZEN=0 ;;
    --dry-run)      DRY_RUN=1 ;;
    -v|--verbose)   VERBOSE=1 ;;
    -h|--help)      usage; exit 0 ;;
    *) err "unknown option: $1"; usage; exit 2 ;;
  esac
  shift
done

[[ $RETRIES =~ ^[0-9]+$ ]] || die "--retries must be a number"
(( SKIP_INSTALL && SKIP_DB )) && die "--skip-install and --skip-db leave nothing to do"

# In CI, always use the frozen lockfile and never prompt.
if [[ -n ${CI:-} ]]; then FROZEN=1; ASSUME_YES=1; fi

LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/setup.XXXXXX")"
trap 'rm -rf "$LOG_DIR"' EXIT
trap 'err "interrupted"; exit 130' INT TERM
trap 'err "unexpected failure at line $LINENO"' ERR

# ---------- pre-flight ----------
version_ge() { [[ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" == "$2" ]]; }  # $1 >= $2

preflight() {
  command -v node >/dev/null || die "node not found"
  command -v pnpm >/dev/null || {
    if command -v corepack >/dev/null; then
      warn "pnpm not found; enabling it via corepack"
      corepack enable && corepack prepare pnpm@latest --activate >/dev/null 2>&1 || true
    fi
    command -v pnpm >/dev/null || die "pnpm not found (install: npm i -g pnpm, or corepack enable)"
  }

  # Respect "engines.node" in package.json when it is a simple ">=X" range.
  if [[ -f package.json ]] && command -v node >/dev/null; then
    local want have
    want="$(node -p "((require('./package.json').engines||{}).node||'').replace(/[^0-9.]/g,'')" 2>/dev/null || true)"
    have="$(node -p 'process.versions.node')"
    if [[ -n $want ]] && ! version_ge "$have" "$want"; then
      die "Node $have is older than the required $want (engines.node)"
    fi
  fi

  [[ -f pnpm-lock.yaml ]] || { (( FROZEN )) && die "pnpm-lock.yaml missing (needed for --frozen-lockfile)"; }
  [[ -f pnpm-workspace.yaml ]] || warn "pnpm-workspace.yaml not found; --filter may match nothing"
}

# ---------- DATABASE_URL discovery + safety guard ----------
load_database_url() {
  if [[ -z ${DATABASE_URL:-} && -f .env ]]; then
    local line
    line="$(grep -E '^[[:space:]]*DATABASE_URL=' .env | tail -n1 || true)"
    if [[ -n $line ]]; then
      DATABASE_URL="${line#*=}"
      DATABASE_URL="${DATABASE_URL%\"}"; DATABASE_URL="${DATABASE_URL#\"}"
      export DATABASE_URL
    fi
  fi
}

is_local_db() {
  [[ $1 =~ (localhost|127\.0\.0\.1|\[::1\]|host\.docker\.internal|@db[:/]|\.db$|^file:|^sqlite:) ]]
}

mask_url() { printf '%s' "$1" | sed -E 's#(://[^:/@]+):[^@]*@#\1:****@#'; }

guard_database() {
  load_database_url
  if [[ -z ${DATABASE_URL:-} ]]; then
    warn "DATABASE_URL is not set (environment or .env); the push may fail or use package defaults"
    return 0
  fi
  info "Database target: $(mask_url "$DATABASE_URL")"
  if ! is_local_db "$DATABASE_URL" && (( !ASSUME_YES )); then
    warn "This does not look like a local database. 'push' can drop or alter tables."
    [[ -t 0 ]] || die "refusing to push to a remote database non-interactively (pass --yes)"
    local reply
    read -r -p "Push the schema to this database? [y/N] " reply
    [[ $reply =~ ^[Yy]$ ]] || die "aborted by user"
  fi
}

# ---------- step runner ----------
declare -a RESULTS=()

run_step() {   # name cmd...
  local name="$1"; shift
  local log="$LOG_DIR/${name//[^A-Za-z0-9]/_}.log" status=0 start=$SECONDS
  info "$name: $*"
  if (( DRY_RUN )); then RESULTS+=("SKIP|$name|0"); return 0; fi

  if (( VERBOSE )); then "$@" 2>&1 | tee "$log" || status=${PIPESTATUS[0]}
  else "$@" >"$log" 2>&1 || status=$?; fi

  local elapsed=$((SECONDS - start))
  if (( status == 0 )); then
    ok "$name (${elapsed}s)"; RESULTS+=("PASS|$name|$elapsed")
  else
    err "$name failed (exit $status, ${elapsed}s)"
    (( VERBOSE )) || { printf '%s--- last 40 lines ---%s\n' "$YELLOW" "$RESET" >&2; tail -n 40 "$log" >&2; }
    RESULTS+=("FAIL|$name|$elapsed")
    return "$status"
  fi
}

run_with_retries() {   # name cmd...  (retries only the DB push, e.g. while the DB boots)
  local name="$1"; shift
  local attempt=1 delay=2
  until run_step "$name" "$@"; do
    (( attempt > RETRIES )) && return 1
    warn "attempt $attempt/$((RETRIES + 1)) failed; retrying in ${delay}s (is the database up?)"
    RESULTS=("${RESULTS[@]/FAIL|$name|*/}")   # drop the transient failure from the summary
    sleep "$delay"
    delay=$(( delay < 16 ? delay * 2 : 16 )); attempt=$((attempt + 1))
  done
}

summary() {
  echo; printf '%sSummary%s\n' "$BOLD" "$RESET"
  local e s n t total=0
  for e in "${RESULTS[@]}"; do
    [[ -n $e ]] || continue
    IFS='|' read -r s n t <<<"$e"; total=$((total + t))
    case "$s" in
      PASS) printf '  %s✔%s %-18s %4ss\n' "$GREEN" "$RESET" "$n" "$t" ;;
      FAIL) printf '  %s✘%s %-18s %4ss\n' "$RED"   "$RESET" "$n" "$t" ;;
      SKIP) printf '  %s-%s %-18s (dry run)\n' "$YELLOW" "$RESET" "$n" ;;
    esac
  done
  printf '  %-20s %4ss\n' total "$total"
}

# ---------- main ----------
preflight
info "node $(node -p 'process.versions.node')  pnpm $(pnpm --version)"

if (( !SKIP_INSTALL )); then
  if (( FROZEN )); then run_step "install" pnpm install --frozen-lockfile
  else run_step "install" pnpm install; fi
fi

if (( !SKIP_DB )); then
  guard_database
  run_with_retries "db $DB_SCRIPT" pnpm --filter "$DB_FILTER" "$DB_SCRIPT" || { summary; exit 1; }
fi

summary
printf '\n%sSetup complete.%s\n' "$GREEN$BOLD" "$RESET"
