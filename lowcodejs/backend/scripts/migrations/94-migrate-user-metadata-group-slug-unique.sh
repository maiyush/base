#!/bin/sh
# Migration: one live slug for user metadata groups. Reports the duplicates
# (deletes nothing) and stays pending; clean, it creates the unique index.
# Idempotent.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "94-migrate-user-metadata-group-slug-unique" "$@"
