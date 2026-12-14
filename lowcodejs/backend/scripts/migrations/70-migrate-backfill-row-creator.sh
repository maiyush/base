#!/bin/sh
# Migration: fills the creator of the old rows (created through the form before
# ec80cfc) with the updater. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "70-migrate-backfill-row-creator" "$@"
