#!/bin/sh
# Migration: relationship-lift-out-of-groups
# Promotes RELATIONSHIP fields nested in FIELD_GROUP to the table's top level
# (RELATIONSHIP is always top-level, §2), merging (dedup) the data of the group's items
# into a top-level array. Runs BEFORE the embedded→links conversion (15).
# Idempotent: skips if the MIGRATION_RELATIONSHIP_LIFT_OUT_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "14-migrate-relationship-lift-out-of-groups" "$@"
