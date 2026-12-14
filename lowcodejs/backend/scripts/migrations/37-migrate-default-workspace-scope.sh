#!/bin/sh
# Migration: stamps `workspace` on the 10 scoped collections that belonged to the
# installation. Runs after 36 (reads the workspace id in the instance Setting).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "37-migrate-default-workspace-scope" "$@"
