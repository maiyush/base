#!/bin/sh
# Migration: relationship-links-to-fk
# Converts the links (RelationshipLink) of 1:1 and 1:N relationships into a single
# inline FK in the row itself (FK-inline model). N:N stays in the pivot (links
# preserved). Runs AFTER 15 (embedded → links) and 16 (endpoint flags).
# Idempotent: skips if the MIGRATION_RELATIONSHIP_LINKS_TO_FK_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "17-migrate-relationship-links-to-fk" "$@"
