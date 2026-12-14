#!/bin/sh
# Migration: backfill-logger-audit
# Copies into the ROW logs (/logs) the creator/updater/objectCreatedAt/
# objectUpdatedAt fields of the referenced record, read from the dynamic table rows.
# Idempotent via the MIGRATION_LOGGER_AUDIT_AT marker in the Setting singleton.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "13-migrate-backfill-logger-audit" "$@"
