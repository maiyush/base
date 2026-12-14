#!/bin/sh
# Migration: backfill-extension-table-settings
# Ensures the `tableSettings` field (default {}) on the existing Extension docs — the
# Mixed field was added to the model along with the row-access guard. The default only
# applies on new reads/writes; here we persist {} on the old
# docs. Idempotent via the MIGRATION_EXTENSION_TABLE_SETTINGS_AT marker.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "20-migrate-backfill-extension-table-settings" "$@"
