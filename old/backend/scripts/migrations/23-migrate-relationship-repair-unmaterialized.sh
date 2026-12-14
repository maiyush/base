#!/bin/sh
# Migration: relationship-repair-unmaterialized
# Rebuilds the links of FK-inline relationships from the surviving embedded data
# (definition materialized with 0 links) and materializes RELATIONSHIP fields that
# fell into the gap of migrations 14/15 (group without a slug). Idempotent via the marker
# MIGRATION_RELATIONSHIP_REPAIR_AT. Passes "$@" (e.g. --force) on to node.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "23-migrate-relationship-repair-unmaterialized" "$@"
