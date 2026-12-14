#!/bin/sh
# Migration: separates the tableScope.mode='all' that was a factory default from the one
# that was the operator's choice. tableSettings with keys becomes 'specific' with the ids
# of the configured tables; without keys it becomes 'none' (never configured).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "52-migrate-extension-table-scope-none" "$@"
