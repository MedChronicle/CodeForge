#!/usr/bin/env bash
# verify.sh - run the full backend + frontend verification pipeline.
#
# Usage:
#   ./verify.sh [options]
#
# Options:
#   --backend-only     Run only backend checks
#   --frontend-only    Run only frontend checks
#   --skip-build       Skip the frontend production build
#   --keep-going       Run all steps even if one fails (report at the end)
#   --install          Install dependencies before running checks
#   -v, --verbose      Show full output of every step
#   -h, --help         Show this help

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/verify.XXXXXX")"

RUN_BACKEND=1
RUN_FRONTEND=1
SKIP_BUILD=0
KEEP_GOING=0
DO_INSTALL=0
VERBOSE=0

# ---------- output helpers ----------
if [[ -t 1 ]]; then
  RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'
  BLUE=$'\033[34m'; BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  RED=""; GREEN=""; YELLOW=""; BLUE=""; BOLD=""; RESET=""
fi

info() { printf '%s==>%s %s\n' "$BLUE$BOLD" "$RESET" "$*"; }
warn() { printf '%swarn:%s %s\n' "$YELLOW$BOLD" "$RESET" "$*" >&2; }
err()  { printf '%serror:%s %s\n' "$RED$BOLD" "$RESET" "$*" >&2; }

usage() { sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# ---------- argument parsing ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --backend-only)  RUN_FRONTEND=0 ;;
    --frontend-only) RUN_BACKEND=0 ;;
    --skip-build)    SKIP_BUILD=1 ;;
    --keep-going)    KEEP_GOING=1 ;;
    --install)       DO_INSTALL=1 ;;
    -v|--verbose)    VERBOSE=1 ;;
    -h|--help)       usage; exit 0 ;;
    *) err "unknown option: $1"; usage; exit 2 ;;
  esac
  shift
done

if (( !RUN_BACKEND && !RUN_FRONTEND )); then
  err "--backend-only and --frontend-only cannot be combined"
  exit 2
fi

# ---------- cleanup / error handling ----------
on_error() {
  local code=$? line=$1
  err "unexpected failure at line ${line} (exit ${code})"
}
trap 'on_error $LINENO' ERR
trap 'rm -rf "$LOG_DIR"' EXIT
trap 'err "interrupted"; exit 130' INT TERM

# ---------- step runner ----------
declare -a RESULTS=()
FAILED=0

run_step() {
  local name="$1"; shift
  local log="$LOG_DIR/${name//[^A-Za-z0-9]/_}.log"
  local start end status=0
  start=$(date +%s)
  info "$name"

  if (( VERBOSE )); then
    "$@" 2>&1 | tee "$log" || status=${PIPESTATUS[0]}
  else
    "$@" >"$log" 2>&1 || status=$?
  fi

  end=$(date +%s)
  local elapsed=$(( end - start ))

  if (( status == 0 )); then
    printf '    %sPASS%s  %s (%ss)\n' "$GREEN$BOLD" "$RESET" "$name" "$elapsed"
    RESULTS+=("PASS|$name|$elapsed")
  else
    printf '    %sFAIL%s  %s (%ss)\n' "$RED$BOLD" "$RESET" "$name" "$elapsed"
    RESULTS+=("FAIL|$name|$elapsed")
    FAILED=1
    if (( !VERBOSE )); then
      printf '%s---- last 40 lines of output ----%s\n' "$YELLOW" "$RESET"
      tail -n 40 "$log"
      printf '%s---------------------------------%s\n' "$YELLOW" "$RESET"
    fi
    if (( !KEEP_GOING )); then
      print_summary
      exit 1
    fi
  fi
}

print_summary() {
  echo
  printf '%sSummary%s\n' "$BOLD" "$RESET"
  local entry status name secs total=0
  for entry in "${RESULTS[@]}"; do
    IFS='|' read -r status name secs <<<"$entry"
    total=$(( total + secs ))
    if [[ $status == PASS ]]; then
      printf '  %s✔%s %-28s %4ss\n' "$GREEN" "$RESET" "$name" "$secs"
    else
      printf '  %s✘%s %-28s %4ss\n' "$RED" "$RESET" "$name" "$secs"
    fi
  done
  printf '  %-30s %4ss\n' "total" "$total"
}

# ---------- pre-flight ----------
require() {
  command -v "$1" >/dev/null 2>&1 || { err "required tool not found: $1"; exit 127; }
}

preflight() {
  if (( RUN_BACKEND )); then
    require python3
    [[ -d "$ROOT_DIR/backend" ]] || { err "missing directory: backend"; exit 1; }
    python3 -c 'import pytest' 2>/dev/null \
      || { err "pytest is not installed (try: --install)"; exit 1; }
  fi
  if (( RUN_FRONTEND )); then
    require node
    require npm
    [[ -d "$ROOT_DIR/frontend" ]] || { err "missing directory: frontend"; exit 1; }
    if [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
      err "frontend/node_modules missing (try: --install)"
      exit 1
    fi
  fi
}

install_deps() {
  if (( RUN_BACKEND )) && [[ -f "$ROOT_DIR/backend/requirements.txt" ]]; then
    run_step "install backend deps" python3 -m pip install -q -r "$ROOT_DIR/backend/requirements.txt"
  fi
  if (( RUN_FRONTEND )); then
    if [[ -f "$ROOT_DIR/frontend/package-lock.json" ]]; then
      run_step "install frontend deps" npm --prefix "$ROOT_DIR/frontend" ci --no-audit --no-fund
    else
      run_step "install frontend deps" npm --prefix "$ROOT_DIR/frontend" install --no-audit --no-fund
    fi
  fi
}

# ---------- main ----------
cd "$ROOT_DIR"
info "Logs: $LOG_DIR"

(( DO_INSTALL )) && install_deps
preflight

if (( RUN_BACKEND )); then
  run_step "backend: compile"  python3 -m compileall -q backend
  run_step "backend: tests"    python3 -m pytest -q backend/tests
fi

if (( RUN_FRONTEND )); then
  run_step "frontend: typecheck" npm --prefix frontend run typecheck
  run_step "frontend: tests"     npm --prefix frontend run test -- --run
  if (( !SKIP_BUILD )); then
    run_step "frontend: build"   npm --prefix frontend run build
  fi
fi

print_summary

if (( FAILED )); then
  err "verification failed"
  exit 1
fi
printf '\n%sAll checks passed.%s\n' "$GREEN$BOLD" "$RESET"
