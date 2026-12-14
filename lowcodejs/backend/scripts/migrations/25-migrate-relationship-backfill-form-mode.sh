#!/bin/sh
# Migration: backfill of formMode='manage' on N:N mirror fields
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "25-migrate-relationship-backfill-form-mode" "$@"
