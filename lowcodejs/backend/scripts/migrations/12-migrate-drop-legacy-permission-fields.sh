#!/bin/sh
# Migration: drop-legacy-permission-fields
# Removes the legacy fields (visibility/collaboration/administrators of the tables and
# showIn* of the fields) from the documents ALREADY migrated to the new model.
# Runs AFTER 09/10/11 (backfills). Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "12-migrate-drop-legacy-permission-fields" "$@"
