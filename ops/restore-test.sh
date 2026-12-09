#!/usr/bin/env bash
# Restores a database dump into a throw-away database and checks the main tables.
# Usage: PGHOST=... PGUSER=... PGPASSWORD=... ops/restore-test.sh <dump.sql.gz>
# (the standard libpq variables pick the server; the user needs CREATEDB).
# The live database is never touched: the dump goes into "ghande_restore_test",
# which is dropped at the end. See docs/runbook-backup.md.
set -euo pipefail

DUMP="${1:?usage: restore-test.sh <dump.sql.gz>}"
DB=ghande_restore_test

psql -d postgres -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
trap 'psql -d postgres -q -c "DROP DATABASE IF EXISTS $DB" >/dev/null' EXIT

gunzip -c "$DUMP" | psql -d "$DB" -v ON_ERROR_STOP=1 -q >/dev/null

for t in users words suggestions votes; do
  n=$(psql -d "$DB" -tAc "SELECT count(*) FROM $t")
  echo "$t: $n rows"
done
psql -d "$DB" -tAc "SELECT 'latest migration: ' || max(name) FROM schema_migrations"
echo "restore test passed"
