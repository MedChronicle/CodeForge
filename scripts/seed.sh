#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DB_FILE="algoforge.db"
BACKUP_DIR="backups/db"
MODULE="backend.seed.seed_data"
RESET=0; ASSUME_YES=0; BACKUP=1; IF_MISSING=0; DRY_RUN=0; VERBOSE=0
EXTRA_ARGS=()

# ---------- output helpers ----------
if [[ -t 1 ]]; then
  RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; CYAN=$'\033[36m'
  BOLD=$'\033[1m'; RESET_C=$'\033[0m'
else
  RED=""; GREEN=""; YELLOW=""; CYAN=""; BOLD=""; RESET_C=""
fi
info() { printf '%s==>%s %s\n' "$CYAN$BOLD" "$RESET_C" "$*"; }
ok()   { printf '%s ✔%s  %s\n' "$GREEN$BOLD" "$RESET_C" "$*"; }
warn() { printf '%swarn:%s %s\n' "$YELLOW$BOLD" "$RESET_C" "$*" >&2; }
err()  { printf '%serror:%s %s\n' "$RED$BOLD" "$RESET_C" "$*" >&2; }
die()  { err "$*"; exit 1; }
usage() { sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# ---------- arguments ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --reset)      RESET=1 ;;
    --yes|-y)     ASSUME_YES=1 ;;
    --no-backup)  BACKUP=0 ;;
    --if-missing) IF_MISSING=1 ;;
    --db)         DB_FILE="${2:?--db needs a value}"; shift ;;
    --dry-run)    DRY_RUN=1 ;;
    -v|--verbose) VERBOSE=1 ;;
    -h|--help)    usage; exit 0 ;;
    --)           shift; EXTRA_ARGS=("$@"); break ;;
    *) err "unknown option: $1"; usage; exit 2 ;;
  esac
  shift
done

(( RESET && IF_MISSING )) && die "--reset and --if-missing cannot be combined"

# ---------- interpreter ----------
PYTHON="${PYTHON:-}"
if [[ -z $PYTHON ]]; then
  if   [[ -x .venv/bin/python ]]; then PYTHON=.venv/bin/python
  elif command -v python3 >/dev/null 2>&1; then PYTHON=python3
  elif command -v python  >/dev/null 2>&1; then PYTHON=python
  else die "no Python interpreter found (set PYTHON=...)"; fi
fi

# ---------- pre-flight ----------
[[ -d backend ]] || die "run from the project (backend/ not found)"
"$PYTHON" -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('$MODULE') else 1)" 2>/dev/null \
  || die "module not found: $MODULE (is the venv set up? try: .venv/bin/pip install -r backend/requirements.txt)"
[[ -f .env ]] || warn ".env not found; the seed may fall back to defaults"

# ---------- decide what to do ----------
if (( IF_MISSING )) && [[ -f $DB_FILE ]]; then
  ok "$DB_FILE already exists; nothing to do"
  exit 0
fi

if [[ -f $DB_FILE && $RESET -eq 0 ]]; then
  warn "$DB_FILE already exists; seeding on top of existing data (use --reset for a clean start)"
fi

confirm() {
  (( ASSUME_YES )) && return 0
  [[ -t 0 ]] || die "refusing to reset without confirmation in a non-interactive shell (pass --yes)"
  local reply
  read -r -p "This will delete $DB_FILE. Continue? [y/N] " reply
  [[ $reply =~ ^[Yy]$ ]]
}

backup_db() {
  mkdir -p "$BACKUP_DIR"
  local dest
  dest="$BACKUP_DIR/$(basename "$DB_FILE").$(date +%Y%m%d-%H%M%S).bak"
  cp -p "$DB_FILE" "$dest"
  ok "Backup saved: $dest"
}

if (( RESET )) && [[ -f $DB_FILE ]]; then
  if (( DRY_RUN )); then
    info "[dry run] would delete $DB_FILE$( (( BACKUP )) && printf ' (after backing it up)' )"
  else
    confirm || { warn "Aborted; nothing changed"; exit 1; }
    (( BACKUP )) && backup_db
    rm -f "$DB_FILE" "$DB_FILE-wal" "$DB_FILE-shm"
    ok "Removed $DB_FILE"
  fi
fi

# ---------- run the seed ----------
cmd=("$PYTHON" -m "$MODULE" ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"})
info "Seeding: ${cmd[*]}"
if (( DRY_RUN )); then
  ok "[dry run] nothing executed"
  exit 0
fi

LOG_FILE="$(mktemp "${TMPDIR:-/tmp}/algoforge-seed.XXXXXX")"
trap 'rm -f "$LOG_FILE"' EXIT
start=$SECONDS
status=0

if (( VERBOSE )); then
  "${cmd[@]}" 2>&1 | tee "$LOG_FILE" || status=${PIPESTATUS[0]}
else
  "${cmd[@]}" >"$LOG_FILE" 2>&1 || status=$?
fi

if (( status != 0 )); then
  err "Seed failed (exit $status). Last 40 lines:"
  tail -n 40 "$LOG_FILE" >&2
  exit "$status"
fi

# ---------- verify ----------
[[ -f $DB_FILE ]] || warn "Seed finished but $DB_FILE was not created (check that the seed uses this path)"

if [[ -f $DB_FILE ]] && command -v sqlite3 >/dev/null 2>&1; then
  tables="$(sqlite3 "$DB_FILE" "SELECT count(*) FROM sqlite_master WHERE type='table';" 2>/dev/null || echo '?')"
  size="$(du -h "$DB_FILE" | cut -f1)"
  ok "Database ready: $DB_FILE ($tables tables, $size) in $((SECONDS - start))s"
else
  ok "Seed completed in $((SECONDS - start))s"
fi
