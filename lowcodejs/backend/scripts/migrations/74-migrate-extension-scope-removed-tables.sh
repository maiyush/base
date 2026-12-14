#!/bin/sh
# Migration: removes from tableScope.tableIds and from the tableSettings keys of the
# extensions the ids of tables that no longer exist (deleted before the table.removed
# subscriber). A trashed table stays.
# Idempotent: on the second pass every remaining id exists; skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "74-migrate-extension-scope-removed-tables" "$@"
