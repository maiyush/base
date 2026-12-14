#!/bin/sh
# Migration: backfill-relationship-create-records
# Backfills record creation on existing relationship fields.
# Idempotent: skips if the marker is already set in the Setting.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "04-migrate-backfill-relationship-create-records" "$@"
