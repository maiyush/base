#!/bin/sh
# Migration: ensures MANAGE_WORKSPACE in the installation's Master group, so the
# "Workspaces" item shows up in the menu of whoever already had the installation before the workspaces
# slice. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "35-migrate-grant-manage-workspace" "$@"
