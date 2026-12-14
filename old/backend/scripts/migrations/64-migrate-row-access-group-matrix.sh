#!/bin/sh
# Migration: remaps the row-access groupMatrix to the default workspace
# groups (38 copied the groups, 41 moved the state, neither looked at the matrix).
# Idempotent: skips if the marker is set; the remapped matrix no longer matches the map.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "64-migrate-row-access-group-matrix" "$@"
