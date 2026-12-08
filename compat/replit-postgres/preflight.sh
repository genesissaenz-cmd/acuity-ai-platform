#!/bin/sh
set -eu
if [ -z "${DATABASE_URL:-}" ]; then
  printf '%s\n' '{"status":"fail","reason":"DATABASE_URL is required"}' >&2
  exit 2
fi
if ! command -v psql >/dev/null 2>&1; then
  printf '%s\n' '{"status":"fail","reason":"psql is not installed"}' >&2
  exit 2
fi
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -At -f "$(dirname "$0")/preflight.sql"
