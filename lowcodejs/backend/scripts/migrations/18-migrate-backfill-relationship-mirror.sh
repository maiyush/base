#!/bin/sh
# Migration: backfill-relationship-mirror
# Writes the denormalized mirror `relationship.mirror` (multiple/visible/label of the
# opposite side) on RELATIONSHIP fields. Without it, roleOfField returns null and the
# row read/write falls back to the legacy path (pivot), diverging from the
# /links endpoints (FK-inline). Runs AFTER 16 (endpoint flags) and 17 (links→FK).
# Idempotent: skips if the MIGRATION_RELATIONSHIP_MIRROR_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "18-migrate-backfill-relationship-mirror" "$@"
