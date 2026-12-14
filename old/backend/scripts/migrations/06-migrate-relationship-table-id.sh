#!/bin/sh
# Migration: relationship-table-id
# Backfills relationship.table._id on RELATIONSHIP Field docs where
# the _id is missing. Ensures relationship refs are slug independent.
# Idempotent: skips if the MIGRATION_RELATIONSHIP_TABLE_ID_AT marker is already set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "06-migrate-relationship-table-id" "$@"
