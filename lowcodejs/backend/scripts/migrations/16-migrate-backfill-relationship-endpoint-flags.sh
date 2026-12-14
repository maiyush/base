#!/bin/sh
# Migration: backfill-relationship-endpoint-flags
# Ensures the `visible` flag (top-level and in relationship.visible) on RELATIONSHIP
# fields that do not have it yet. Does not touch multiple nor relationshipId.
# Idempotent: skips if the MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "16-migrate-backfill-relationship-endpoint-flags" "$@"
