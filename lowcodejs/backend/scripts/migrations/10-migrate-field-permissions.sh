#!/bin/sh
# Migration: field-permissions
# Backfills the per-context visibility (list/form/detail) from the legacy
# showIn* booleans. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "10-migrate-field-permissions" "$@"
