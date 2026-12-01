#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
PID_DIR="${ROOT_DIR}/e2e/.run"

stop_pidfile() {
  local file="$1"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
    rm -f "$file"
  fi
}

stop_pidfile "${PID_DIR}/api.pid"
stop_pidfile "${PID_DIR}/wp-stub.pid"
stop_pidfile "${PID_DIR}/auth-emulator.pid"
stop_pidfile "${PID_DIR}/ssr.pid"

# Kill orphan emulator / stub by port if needed
for port in 9099 4010 3000 4000; do
  if command -v fuser >/dev/null 2>&1; then
    fuser -k "${port}/tcp" >/dev/null 2>&1 || true
  fi
done

echo "E2E stack stopped (MariaDB left running)."
