#!/bin/sh
# Migration: relationship-cleanup-broken-definitions
# Quarantines mirror fields whose RelationshipDefinitions reference tables
# that do not exist (generated before the cleanupTable fix). Idempotent via the
# MIGRATION_RELATIONSHIP_BROKEN_DEFINITIONS_AT marker. Passes "$@" on to node.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "26-migrate-relationship-cleanup-broken-definitions" "$@"
