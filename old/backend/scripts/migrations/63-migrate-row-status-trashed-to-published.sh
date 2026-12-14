#!/bin/sh
# Migration: removes the `status: 'trashed'` that 07 and 59 wrote (the status
# today is draft/published; the trash is `trashedAt`).
# Idempotent: skips if the marker is set; only touches a row with `status: 'trashed'`.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "63-migrate-row-status-trashed-to-published" "$@"
