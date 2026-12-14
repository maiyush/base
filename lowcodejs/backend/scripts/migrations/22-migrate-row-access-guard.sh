#!/bin/sh
# Migration: row-access-guard
# Marker only (no-op): row access control (per-group visibility,
# creator bypass, time window) is evaluated at runtime and the visibility field
# + the rows backfill happen at bind time (onTableBound), idempotently.
# There is no standalone backfill here. Records the MIGRATION_ROW_ACCESS_GUARD_AT marker
# only to keep the version trail complete.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "22-migrate-row-access-guard" "$@"
