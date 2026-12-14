#!/bin/sh
# Migration: backfill-storage-location
# Populates the `location` and `migration_status` fields on every Storage doc
# that lacks them. Needed after the storage-migration feature.
# Idempotent: skips if the MIGRATION_STORAGE_LOCATION_AT marker is already set.
set -e
. "$(dirname "$0")/_lib.sh"
# Disabled: the backfill runs through the storage-migration feature itself.
# Do not re-enable without confirming the feature does not cover the backfill.
# run_migration "03-migrate-backfill-storage-location" "$@"
