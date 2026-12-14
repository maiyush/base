#!/bin/sh
# Migration: stamps the conditional-fields config with the default workspace and
# drops the global unique index of tableId, which now applies per workspace.
# Runs after 36. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "51-migrate-conditional-fields-config-into-default-workspace" "$@"
