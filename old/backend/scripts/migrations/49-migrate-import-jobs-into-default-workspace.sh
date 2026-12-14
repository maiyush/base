#!/bin/sh
# Migration: stamps the import jobs with the default workspace, now that the
# schema got the workspaceScope plugin. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "49-migrate-import-jobs-into-default-workspace" "$@"
