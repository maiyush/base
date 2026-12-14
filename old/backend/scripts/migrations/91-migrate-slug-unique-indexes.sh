#!/bin/sh
# Migration: one live slug per environment for menus and user groups. Reports the
# duplicates (deletes nothing) and stays pending; clean, it creates the unique indexes.
# Idempotent.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "91-migrate-slug-unique-indexes" "$@"
