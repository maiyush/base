#!/bin/sh
# Migration: fills the `status` of the rows 07 left without the key.
# Idempotent: skips if the marker is set; only touches a row without `status`.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "59-migrate-backfill-row-status" "$@"
