#!/bin/sh
# Migration: stamps the old error_logs records with the default workspace,
# now that the model got the workspaceScope plugin. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "42-migrate-error-logs-into-default-workspace" "$@"
