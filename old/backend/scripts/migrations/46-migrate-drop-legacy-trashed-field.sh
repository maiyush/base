#!/bin/sh
# Migration: deletes the legacy native field `trashed` (type TRASHED) that
# migration 07 left behind when it switched the row trash to trashedAt/status.
# The orphan only breaks in a field group, whose schema is rebuilt on every read:
# `BY_TYPE[field.type] is not a function` -> 500 on the listing (Kanban).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "46-migrate-drop-legacy-trashed-field" "$@"
