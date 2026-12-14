#!/bin/sh
# Migration: relationship-dedup-consolidate
# Consolidates duplicate RelationshipDefinitions per source field (same
# source.field._id): elects the canonical one, repoints links, trashes the losers + the
# orphan mirror fields, resyncs the cardinality flags and creates the partial
# UNIQUE index on source.field._id. Idempotent via the marker
# MIGRATION_RELATIONSHIP_DEDUP_AT. Passes "$@" on to node.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "28-migrate-relationship-dedup-consolidate" "$@"
