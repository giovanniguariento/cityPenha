#!/usr/bin/env bash
# Starts MariaDB (test compose), Auth emulator, WP stub, and backend API.
# Frontend is started by Playwright webServer (or separately for SSR).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./stack-env.sh
source "${SCRIPT_DIR}/stack-env.sh"

mkdir -p "${E2E_FRONT_DIR}/e2e/.run"
PID_DIR="${E2E_FRONT_DIR}/e2e/.run"

echo "==> MariaDB test (docker compose)"
docker compose -f "${E2E_BACK_DIR}/docker-compose.test.yml" up -d

echo "==> Waiting for MariaDB on ${DATABASE_HOST}:${DATABASE_PORT}"
for i in $(seq 1 90); do
  if docker compose -f "${E2E_BACK_DIR}/docker-compose.test.yml" exec -T db-test \
    healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then
    break
  fi
  sleep 2
  if [[ "$i" -eq 90 ]]; then
    echo "MariaDB did not become ready" >&2
    exit 1
  fi
done
sleep 2

echo "==> Prisma migrate"
(
  cd "${E2E_BACK_DIR}"
  DATABASE_URL="${DATABASE_URL}" DATABASE_NAME="${DATABASE_NAME}" npx prisma migrate deploy
)

echo "==> Firebase Auth Emulator"
(
  cd "${E2E_FRONT_DIR}/e2e"
  npx --prefix "${E2E_FRONT_DIR}" firebase emulators:start --only auth \
    --project "${FIREBASE_PROJECT_ID}" \
    --config "${E2E_FRONT_DIR}/e2e/firebase.json"
) >"${PID_DIR}/auth-emulator.log" 2>&1 &
echo $! >"${PID_DIR}/auth-emulator.pid"

echo "==> WordPress stub"
node "${E2E_FRONT_DIR}/e2e/stubs/wordpress-stub.mjs" \
  >"${PID_DIR}/wp-stub.log" 2>&1 &
echo $! >"${PID_DIR}/wp-stub.pid"

echo "==> Waiting for Auth + WP stub"
for i in $(seq 1 60); do
  auth_code="$(curl -s -o /dev/null -w '%{http_code}' "http://${FIREBASE_AUTH_EMULATOR_HOST}/" || true)"
  if [[ -n "${auth_code}" && "${auth_code}" != "000" ]] \
    && curl -sf "${ENV_API_WORDPRESS}/categories" >/dev/null 2>&1; then
    break
  fi
  sleep 1
  if [[ "$i" -eq 60 ]]; then
    echo "Auth emulator or WP stub failed to start" >&2
    exit 1
  fi
done

echo "==> E2E prepare (DB seed + Auth users)"
(
  cd "${E2E_BACK_DIR}"
  env \
    FIREBASE_AUTH_EMULATOR_HOST="${FIREBASE_AUTH_EMULATOR_HOST}" \
    FIREBASE_PROJECT_ID="${FIREBASE_PROJECT_ID}" \
    DATABASE_HOST="${DATABASE_HOST}" \
    DATABASE_PORT="${DATABASE_PORT}" \
    DATABASE_USER="${DATABASE_USER}" \
    DATABASE_PASSWORD="${DATABASE_PASSWORD}" \
    DATABASE_NAME="${DATABASE_NAME}" \
    DATABASE_URL="${DATABASE_URL}" \
    npx tsx scripts/e2e-prepare.ts
)

echo "==> Backend API"
(
  cd "${E2E_BACK_DIR}"
  env \
    FIREBASE_AUTH_EMULATOR_HOST="${FIREBASE_AUTH_EMULATOR_HOST}" \
    FIREBASE_PROJECT_ID="${FIREBASE_PROJECT_ID}" \
    ENV_API_WORDPRESS="${ENV_API_WORDPRESS}" \
    ENV_API_WORDPRESS_ADMIN_USER="${ENV_API_WORDPRESS_ADMIN_USER}" \
    ENV_API_WORDPRESS_ADMIN_PASSWORD="${ENV_API_WORDPRESS_ADMIN_PASSWORD}" \
    WORDPRESS_CREDENTIALS_ENCRYPTION_KEY="${WORDPRESS_CREDENTIALS_ENCRYPTION_KEY}" \
    VIEW_VISITOR_SALT="${VIEW_VISITOR_SALT}" \
    XP_PER_READ="${XP_PER_READ}" \
    ADMIN_FIREBASE_UIDS="${ADMIN_FIREBASE_UIDS}" \
    WRITE_RATE_LIMIT_MAX="${WRITE_RATE_LIMIT_MAX}" \
    SIGNUP_RATE_LIMIT_MAX="${SIGNUP_RATE_LIMIT_MAX}" \
    VIEW_RATE_LIMIT_PER_IP="${VIEW_RATE_LIMIT_PER_IP}" \
    LOG_LEVEL="${LOG_LEVEL}" \
    DATABASE_HOST="${DATABASE_HOST}" \
    DATABASE_PORT="${DATABASE_PORT}" \
    DATABASE_USER="${DATABASE_USER}" \
    DATABASE_PASSWORD="${DATABASE_PASSWORD}" \
    DATABASE_NAME="${DATABASE_NAME}" \
    DATABASE_URL="${DATABASE_URL}" \
    DEFAULT_PROFILE_AVATAR_URL="${DEFAULT_PROFILE_AVATAR_URL}" \
    PORT="${PORT}" \
    npx tsx src/server.ts
) >"${PID_DIR}/api.log" 2>&1 &
echo $! >"${PID_DIR}/api.pid"

echo "==> Waiting for API"
for i in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/home" || true)"
  if [[ -n "${code}" && "${code}" != "000" ]]; then
    echo "Stack ready (API :${PORT} → ${code}, Auth :9099, WP :${E2E_WP_STUB_PORT})"
    exit 0
  fi
  sleep 1
done
echo "API failed to start; see ${PID_DIR}/api.log" >&2
tail -n 80 "${PID_DIR}/api.log" >&2 || true
exit 1
