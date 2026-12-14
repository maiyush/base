#!/bin/sh
# Migration: stamps the import connections with the default workspace, before
# the model becomes scoped by workspace. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "80-migrate-import-connections-into-default-workspace" "$@"
