#!/bin/sh
# Migration: row-status-trashed
# Backfills status/draftAt and removes the `trashed` boolean from the dynamic rows and
# group items in the data DB. The trash becomes controlled only by
# trashedAt. Idempotent: skips if the MIGRATION_ROW_STATUS_TRASHED_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "07-migrate-row-status-trashed" "$@"
