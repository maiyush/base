#!/bin/sh
# Migration: stamps the cascade-dropdown config with the default workspace and
# drops the old unique key (targetTableSlug, targetFieldId), which without the
# workspace collides across workspaces. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "50-migrate-cascade-dropdown-config-into-default-workspace" "$@"
