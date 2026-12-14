#!/bin/sh
# Migration: relationship-embedded-to-links
# Converts embedded relationships (array of ObjectIds in row[field.slug]) to
# the pivot model: creates RelationshipDefinition + mirror field in the target + one
# RelationshipLink per ObjectId, validates the count per row and $unsets the array.
# Idempotent: skips if the MIGRATION_RELATIONSHIP_EMBEDDED_TO_LINKS_AT marker is set;
# fields that already have relationship.relationshipId are skipped.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "15-migrate-relationship-embedded-to-links" "$@"
