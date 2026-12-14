#!/bin/sh
# Migration: table-permissions
# Backfills the new permission model (per-action binding + members) from the
# legacy visibility/owner/administrators. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "09-migrate-table-permissions" "$@"
