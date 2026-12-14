#!/bin/sh
# Migration: stamps the password vault channels and entries with the default
# workspace, now that both schemas got the workspaceScope plugin.
# Runs after 36. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "47-migrate-senhas-into-default-workspace" "$@"
