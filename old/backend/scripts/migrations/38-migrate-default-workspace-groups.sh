#!/bin/sh
# Migration: copies the installation groups into the default workspace and remaps the
# table, field and menu bindings, plus the memberships. The installation keeps its
# groups — they are what sustains instance authority. Runs after 36/37.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "38-migrate-default-workspace-groups" "$@"
