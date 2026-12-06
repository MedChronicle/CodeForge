set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

RUN_TRAIN=1; RUN_EVAL=1; DRY_RUN=0; VERBOSE=0
SEED=42
LOG_DIR="logs/ml"
EXTRA_ARGS=()

# ---------- output helpers ----------
if [[ -t 1 ]]; then
  RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; CYAN=$'\033[36m'
  BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  RED=""; GREEN=""; YELLOW=""; CYAN=""; BOLD=""; RESET=""
fi
info() { printf '%s==>%s %s\n' "$CYAN$BOLD" "$RESET" "$*"; }
warn() { printf '%swarn:%s %s\n' "$YELLOW$BOLD" "$RESET" "$*" >&2; }
err()  { printf '%serror:%s %s\n' "$RED$BOLD" "$RESET" "$*" >&2; }
usage() { sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# ---------- arguments ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --train-only) RUN_EVAL=0 ;;
    --eval-only)  RUN_TRAIN=0 ;;
    --seed)       SEED="${2:?--seed needs a value}"; shift ;;
    --log-dir)    LOG_DIR="${2:?--log-dir needs a value}"; shift ;;
    --dry-run)    DRY_RUN=1 ;;
    -v|--verbose) VERBOSE=1 ;;
    -h|--help)    usage; exit 0 ;;
    --)           shift; EXTRA_ARGS=("$@"); break ;;
    *) err "unknown option: $1"; usage; exit 2 ;;
  esac
  shift
done

if (( !RUN_TRAIN && !RUN_EVAL )); then
  err "--train-only and --eval-only cannot be combined"; exit 2
fi
[[ "$SEED" =~ ^[0-9]+$ ]] || { err "--seed must be a non-negative integer"; exit 2; }

# ---------- interpreter + pre-flight ----------
PYTHON="${PYTHON:-}"
if [[ -z "$PYTHON" ]]; then
  if   command -v python3 >/dev/null 2>&1; then PYTHON=python3
  elif command -v python  >/dev/null 2>&1; then PYTHON=python
  else err "no Python interpreter found (set PYTHON=...)"; exit 127; fi
fi

check_module() {
  "$PYTHON" -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('$1') else 1)" 2>/dev/null
}

preflight() {
  [[ -d backend ]] || { err "run from the project root (backend/ not found)"; exit 1; }
  (( RUN_TRAIN )) && ! check_module backend.ml.train    && { err "module not found: backend.ml.train"; exit 1; }
  (( RUN_EVAL ))  && ! check_module backend.ml.evaluate && { err "module not found: backend.ml.evaluate"; exit 1; }
  if [[ -z "${VIRTUAL_ENV:-}" ]]; then
    warn "no virtualenv active; using system Python ($("$PYTHON" --version 2>&1))"
  fi
  return 0
}

# ---------- run state ----------
STAMP="$(date +%Y%m%d-%H%M%S)"
RUN_LOG_DIR="$LOG_DIR/$STAMP"
declare -a RESULTS=()
FAILED=0

on_error() { err "unexpected failure at line $1"; }
trap 'on_error $LINENO' ERR
trap 'err "interrupted"; exit 130' INT TERM

run_step() {
  local name="$1" module="$2"; shift 2
  local log="$RUN_LOG_DIR/$name.log" status=0 start=$SECONDS
  local cmd=("$PYTHON" -m "$module" "$@" ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"})

  info "$name: ${cmd[*]}"
  if (( DRY_RUN )); then
    RESULTS+=("SKIP|$name|0"); return 0
  fi

  if (( VERBOSE )); then
    "${cmd[@]}" 2>&1 | tee "$log" || status=${PIPESTATUS[0]}
  else
    "${cmd[@]}" >"$log" 2>&1 || status=$?
  fi

  local elapsed=$((SECONDS - start))
  if (( status == 0 )); then
    printf '    %sPASS%s  %s (%ss)\n' "$GREEN$BOLD" "$RESET" "$name" "$elapsed"
    RESULTS+=("PASS|$name|$elapsed")
  else
    printf '    %sFAIL%s  %s (%ss, exit %s)\n' "$RED$BOLD" "$RESET" "$name" "$elapsed" "$status"
    RESULTS+=("FAIL|$name|$elapsed")
    FAILED=1
    (( VERBOSE )) || { printf '%s--- last 40 lines of %s ---%s\n' "$YELLOW" "$log" "$RESET"; tail -n 40 "$log"; }
    summary
    exit 1
  fi
}

summary() {
  echo; printf '%sSummary%s  (logs: %s)\n' "$BOLD" "$RESET" "$RUN_LOG_DIR"
  local e s n t total=0
  for e in "${RESULTS[@]}"; do
    IFS='|' read -r s n t <<<"$e"; total=$((total + t))
    case "$s" in
      PASS) printf '  %s✔%s %-12s %4ss\n' "$GREEN"  "$RESET" "$n" "$t" ;;
      FAIL) printf '  %s✘%s %-12s %4ss\n' "$RED"    "$RESET" "$n" "$t" ;;
      SKIP) printf '  %s-%s %-12s (dry run)\n' "$YELLOW" "$RESET" "$n" ;;
    esac
  done
  printf '  %-14s %4ss\n' total "$total"
}

# ---------- main ----------
preflight
mkdir -p "$RUN_LOG_DIR"

export PYTHONHASHSEED="$SEED" SEED
export PYTHONUNBUFFERED=1
info "seed=$SEED  python=$PYTHON  logs=$RUN_LOG_DIR"

(( RUN_TRAIN )) && run_step train    backend.ml.train
(( RUN_EVAL ))  && run_step evaluate backend.ml.evaluate

summary
(( FAILED )) && exit 1
printf '\n%sPipeline finished successfully.%s\n' "$GREEN$BOLD" "$RESET"
