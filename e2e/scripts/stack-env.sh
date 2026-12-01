#!/usr/bin/env bash
# Shared env for local/CI E2E stack. Source from other scripts.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export E2E_FRONT_DIR="${E2E_FRONT_DIR:-$ROOT_DIR}"
export E2E_BACK_DIR="${E2E_BACK_DIR:-$(cd "$ROOT_DIR/../cityPenha-back" 2>/dev/null && pwd || true)}"

if [[ -z "${E2E_BACK_DIR}" || ! -d "${E2E_BACK_DIR}" ]]; then
  # CI checkout path: cityPenha-back sibling under workspace
  if [[ -d "${E2E_FRONT_DIR}/cityPenha-back" ]]; then
    export E2E_BACK_DIR="${E2E_FRONT_DIR}/cityPenha-back"
  else
    echo "E2E_BACK_DIR not found. Set E2E_BACK_DIR to the cityPenha-back checkout." >&2
    exit 1
  fi
fi

export FIREBASE_AUTH_EMULATOR_HOST="${FIREBASE_AUTH_EMULATOR_HOST:-127.0.0.1:9099}"
export FIREBASE_PROJECT_ID="${FIREBASE_PROJECT_ID:-citypenha}"
export E2E_WP_STUB_PORT="${E2E_WP_STUB_PORT:-4010}"
export ENV_API_WORDPRESS="${ENV_API_WORDPRESS:-http://127.0.0.1:${E2E_WP_STUB_PORT}/wp-json/wp/v2}"
export ENV_API_WORDPRESS_ADMIN_USER="${ENV_API_WORDPRESS_ADMIN_USER:-e2e-admin}"
export ENV_API_WORDPRESS_ADMIN_PASSWORD="${ENV_API_WORDPRESS_ADMIN_PASSWORD:-e2e-password}"
export WORDPRESS_CREDENTIALS_ENCRYPTION_KEY="${WORDPRESS_CREDENTIALS_ENCRYPTION_KEY:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"
export VIEW_VISITOR_SALT="${VIEW_VISITOR_SALT:-e2e-visitor-salt}"
export XP_PER_READ="${XP_PER_READ:-10}"
export ADMIN_FIREBASE_UIDS="${ADMIN_FIREBASE_UIDS:-e2e-admin-1}"
export WRITE_RATE_LIMIT_MAX="${WRITE_RATE_LIMIT_MAX:-10000}"
export SIGNUP_RATE_LIMIT_MAX="${SIGNUP_RATE_LIMIT_MAX:-10000}"
export VIEW_RATE_LIMIT_PER_IP="${VIEW_RATE_LIMIT_PER_IP:-10000}"
export LOG_LEVEL="${LOG_LEVEL:-silent}"
export NODE_ENV="${NODE_ENV:-development}"
export PORT="${PORT:-3000}"
export DEFAULT_PROFILE_AVATAR_URL="${DEFAULT_PROFILE_AVATAR_URL:-https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y&s=200}"

# DB defaults match docker-compose.test.yml (host port 3308)
export DATABASE_HOST="${DATABASE_HOST:-127.0.0.1}"
export DATABASE_PORT="${DATABASE_PORT:-3308}"
export DATABASE_USER="${DATABASE_USER:-citypenha}"
export DATABASE_PASSWORD="${DATABASE_PASSWORD:-citypenha}"
export DATABASE_NAME="${DATABASE_NAME:-citypenha_test}"
export DATABASE_URL="${DATABASE_URL:-mysql://${DATABASE_USER}:${DATABASE_PASSWORD}@${DATABASE_HOST}:${DATABASE_PORT}/${DATABASE_NAME}}"
