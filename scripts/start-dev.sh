#!/usr/bin/env bash
# dev.sh - start the AlgoForge API (uvicorn) and frontend (Vite) together.
# Place this file in scripts/ (it resolves the project root as one level up).
#
# Usage: scripts/dev.sh [options]
#
# Options:
#   --api-port N       API port (default: 8000, or $API_PORT)
#   --host HOST        Bind host (default: 127.0.0.1)
#   --no-frontend      Start only the API
#   --no-api           Start only the frontend
#   --reseed           Delete and rebuild algoforge.db
#   --retrain          Retrain the ML model even if the artifact exists
#   --no-reload        Disable uvicorn auto-reload
#   --follow           Stream both server logs to the terminal
#   --kill-ports       Free the API port if something is already using it
#   -h, --help         Show this help

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

API_PORT="${API_PORT:-8000}"
HOST="127.0.0.1"
RUN_API=1; RUN_FRONTEND=1
RESEED=0; RETRAIN=0; RELOAD=1; FOLLOW=0; KILL_PORTS=0

DB_FILE="algoforge.db"
MODEL_FILE="backend/ml/artifacts/skill_estimator.joblib"
LOG_DIR="${TMPDIR:-/tmp}/algoforge-dev"
API_LOG="$LOG_DIR/api.log"
FE_LOG="$LOG_DIR/frontend.log"

# ---------- output helpers ----------
if [[ -t 1 ]]; then
  RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; CYAN=$'\033[36m'
  MAG=$'\033[35m'; BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  RED=""; GREEN=""; YELLOW=""; CYAN=""; MAG=""; BOLD=""; RESET=""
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
    --api-port)    API_PORT="${2:?--api-port needs a value}"; shift ;;
    --host)        HOST="${2:?--host needs a value}"; shift ;;
    --no-frontend) RUN_FRONTEND=0 ;;
    --no-api)      RUN_API=0 ;;
    --reseed)      RESEED=1 ;;
    --retrain)     RETRAIN=1 ;;
    --no-reload)   RELOAD=0 ;;
    --follow)      FOLLOW=1 ;;
    --kill-ports)  KILL_PORTS=1 ;;
    -h|--help)     usage; exit 0 ;;
    *) err "unknown option: $1"; usage; exit 2 ;;
  esac
  shift
done

[[ "$API_PORT" =~ ^[0-9]+$ ]] || die "--api-port must be a number"
(( RUN_API || RUN_FRONTEND )) || die "--no-api and --no-frontend cannot be combined"

# ---------- helpers ----------
port_pids() {
  if command -v lsof >/dev/null 2>&1; then lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null || true
  elif command -v ss >/dev/null 2>&1; then ss -ltnp "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 || true
  fi
}

port_in_use() { [[ -n "$(port_pids "$1")" ]]; }

strip_ansi() { sed -e 's/\x1b\[[0-9;]*[a-zA-Z]//g'; }

# Poll a URL until it answers, or the owning process dies, or we time out.
wait_for_http() {   # url pid timeout_seconds
  local url=$1 pid=$2 limit=$3 waited=0
  while (( waited < limit * 5 )); do
    kill -0 "$pid" 2>/dev/null || return 2
    if command -v curl >/dev/null 2>&1; then
      curl -fsS -o /dev/null --max-time 1 "$url" 2>/dev/null && return 0
    else
      (exec 3<>"/dev/tcp/${url#http://}" ) 2>/dev/null && return 0
    fi
    sleep 0.2; waited=$((waited + 1))
  done
  return 1
}

# ---------- pre-flight ----------
preflight() {
  if (( RUN_API )); then
    [[ -x ".venv/bin/uvicorn" ]] || die "Missing .venv/bin/uvicorn. Run: python3.12 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt"
    if [[ -f backend/requirements.txt && backend/requirements.txt -nt .venv/bin/uvicorn ]]; then
      warn "backend/requirements.txt is newer than the venv; consider: .venv/bin/pip install -r backend/requirements.txt"
    fi
  fi

  if (( RUN_FRONTEND )); then
    command -v node >/dev/null || die "node not found"
    [[ -d frontend/node_modules ]] || die "Missing frontend/node_modules. Run: cd frontend && npm install"
    if [[ -f frontend/package.json && frontend/package.json -nt frontend/node_modules ]]; then
      warn "frontend/package.json is newer than node_modules; consider: cd frontend && npm install"
    fi
  fi

  if [[ ! -f .env ]]; then
    [[ -f .env.example ]] || die "Missing .env and .env.example"
    cp .env.example .env
    ok "Created .env from .env.example (review it before deploying anywhere)"
  fi

  if (( RUN_API )) && port_in_use "$API_PORT"; then
    if (( KILL_PORTS )); then
      warn "Port $API_PORT busy; stopping PID(s): $(port_pids "$API_PORT" | tr '\n' ' ')"
      port_pids "$API_PORT" | xargs kill 2>/dev/null || true
      sleep 1
      port_in_use "$API_PORT" && die "Port $API_PORT is still in use"
    else
      die "Port $API_PORT is already in use. Use --api-port N or --kill-ports."
    fi
  fi
}

# ---------- one-time data setup ----------
setup_data() {
  (( RUN_API )) || return 0

  if (( RESEED )) && [[ -f $DB_FILE ]]; then
    rm -f "$DB_FILE"; warn "Removed $DB_FILE for reseed"
  fi
  if [[ ! -f $DB_FILE ]]; then
    info "Seeding database"
    .venv/bin/python -m backend.seed.seed_data
    ok "Database ready"
  fi

  if (( RETRAIN )) || [[ ! -f $MODEL_FILE ]]; then
    info "Training ML model"
    .venv/bin/python -m backend.ml.train
    ok "Model saved to $MODEL_FILE"
  fi
}

# ---------- process management ----------
API_PID=""; FE_PID=""; TAIL_PID=""
SHUTTING_DOWN=0

launch() {   # logfile cmd...  -> sets LAUNCHED_PID, new process group if possible
  local log=$1; shift
  if command -v setsid >/dev/null 2>&1; then setsid "$@" >"$log" 2>&1 &
  else "$@" >"$log" 2>&1 &
  fi
  LAUNCHED_PID=$!
}

stop_tree() {   # pid
  local pid=$1
  [[ -n $pid ]] || return 0
  kill -0 "$pid" 2>/dev/null || return 0
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.3
  done
  kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
}

cleanup() {
  (( SHUTTING_DOWN )) && return
  SHUTTING_DOWN=1
  trap - EXIT INT TERM
  printf '\n'; info "Shutting down"
  [[ -n $TAIL_PID ]] && kill "$TAIL_PID" 2>/dev/null || true
  stop_tree "$FE_PID"
  stop_tree "$API_PID"
  ok "Stopped. Logs kept in $LOG_DIR"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# ---------- main ----------
preflight
mkdir -p "$LOG_DIR"
: >"$API_LOG"; : >"$FE_LOG"
setup_data

if (( RUN_API )); then
  uv_args=(backend.app.main:app --host "$HOST" --port "$API_PORT")
  (( RELOAD )) && uv_args+=(--reload)
  info "Starting API on http://$HOST:$API_PORT"
  launch "$API_LOG" .venv/bin/uvicorn "${uv_args[@]}"
  API_PID=$LAUNCHED_PID
fi

if (( RUN_FRONTEND )); then
  info "Starting frontend"
  launch "$FE_LOG" npm --prefix frontend run dev -- --host "$HOST"
  FE_PID=$LAUNCHED_PID
fi

# Readiness: the API must answer, and we pull the real Vite URL from its log.
if (( RUN_API )); then
  if wait_for_http "http://$HOST:$API_PORT/docs" "$API_PID" 30; then
    ok "API is up        http://$HOST:$API_PORT   (docs: /docs)"
  else
    err "API failed to become ready. Last log lines:"; tail -n 30 "$API_LOG" >&2; exit 1
  fi
fi

if (( RUN_FRONTEND )); then
  FE_URL=""
  for _ in $(seq 1 100); do
    kill -0 "$FE_PID" 2>/dev/null || { err "Frontend exited. Last log lines:"; tail -n 30 "$FE_LOG" >&2; exit 1; }
    FE_URL="$(strip_ansi <"$FE_LOG" | grep -Eo 'http://[^ ]+' | head -n1 || true)"
    [[ -n $FE_URL ]] && break
    sleep 0.2
  done
  if [[ -n $FE_URL ]]; then ok "Frontend is up   $FE_URL"
  else warn "Frontend URL not detected yet; see $FE_LOG"; fi
fi

printf '\n%sLogs:%s %s\n%sPress Ctrl+C to stop everything.%s\n\n' "$BOLD" "$RESET" "$LOG_DIR" "$BOLD" "$RESET"

if (( FOLLOW )); then
  tail -n 0 -F "$API_LOG" "$FE_LOG" 2>/dev/null &
  TAIL_PID=$!
fi

# Supervise: if either server dies, report it and stop the other.
while true; do
  if [[ -n $API_PID ]] && ! kill -0 "$API_PID" 2>/dev/null; then
    err "API exited unexpectedly. Last log lines:"; tail -n 30 "$API_LOG" >&2; exit 1
  fi
  if [[ -n $FE_PID ]] && ! kill -0 "$FE_PID" 2>/dev/null; then
    err "Frontend exited unexpectedly. Last log lines:"; tail -n 30 "$FE_LOG" >&2; exit 1
  fi
  sleep 1
done
