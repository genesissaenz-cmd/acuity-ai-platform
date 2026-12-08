#!/bin/sh
set -eu
if [ "${ACTIVE_TEST_AUTHORIZATION:-}" != "I_AUTHORIZE_DISPOSABLE_ONLY" ]; then
  printf '%s\n' '{"status":"blocked","reason":"explicit disposable database authorization is required"}' >&2
  exit 2
fi
if [ -z "${DATABASE_URL:-}" ] || ! command -v psql >/dev/null 2>&1; then
  printf '%s\n' '{"status":"blocked","reason":"DATABASE_URL and psql are required"}' >&2
  exit 2
fi
db_name=$(psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -Atc 'SELECT current_database()' 2>/dev/null) || {
  printf '%s\n' '{"status":"fail","reason":"database connection failed"}' >&2
  exit 1
}
case "$db_name" in
  *disposable*|*scratch*|*throwaway*) ;;
  *) printf '%s\n' '{"status":"blocked","reason":"database name must identify a disposable database"}' >&2; exit 2 ;;
esac
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v ON_ERROR_ROLLBACK=interactive -f "$(dirname "$0")/active-test.sql"
