#!/usr/bin/env bash
# One-shot: unit (Karma) + E2E stack + Playwright (incl. SSR).
# Passe --headed para abrir o Chrome e acompanhar unitários e E2E.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

HEADED=0
for arg in "$@"; do
  case "$arg" in
    --headed) HEADED=1 ;;
  esac
done

PID_DIR="${ROOT_DIR}/e2e/.run"
mkdir -p "${PID_DIR}"

cleanup() {
  echo "==> Stopping E2E stack"
  bash "${ROOT_DIR}/e2e/scripts/stop-stack.sh" || true
  if [[ -f "${PID_DIR}/front.pid" ]]; then
    pid="$(cat "${PID_DIR}/front.pid")"
    kill "$pid" 2>/dev/null || true
    rm -f "${PID_DIR}/front.pid"
  fi
}
trap cleanup EXIT

if [[ "$HEADED" == "1" ]]; then
  echo "==> Unit tests (Karma / Chrome visível)"
  npx ng test --watch=false --browsers=Chrome
else
  echo "==> Unit tests (Karma / ChromeHeadless)"
  npx ng test --watch=false --browsers=ChromeHeadless
fi

echo "==> E2E stack (MariaDB + Auth emu + WP stub + API)"
bash "${ROOT_DIR}/e2e/scripts/start-stack.sh"

echo "==> Build + start SSR (:4000)"
npm run build:e2e
API_URL=http://127.0.0.1:3000 PORT=4000 node dist/citypenha/server/server.mjs \
  >"${PID_DIR}/ssr.log" 2>&1 &
echo $! >"${PID_DIR}/ssr.pid"

for i in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:4000/home" >/dev/null 2>&1; then
    break
  fi
  sleep 2
  if [[ "$i" -eq 60 ]]; then
    echo "SSR failed to start; see ${PID_DIR}/ssr.log" >&2
    tail -n 80 "${PID_DIR}/ssr.log" >&2 || true
    exit 1
  fi
done

echo "==> Playwright E2E"
export E2E_BASE_URL=http://127.0.0.1:4200
export E2E_SSR_BASE_URL=http://127.0.0.1:4000
export E2E_API_URL=http://127.0.0.1:3000
if [[ "$HEADED" == "1" ]]; then
  export E2E_HEADED=1
  npx playwright test --headed
else
  npx playwright test
fi

echo "==> Frontend tests OK"
