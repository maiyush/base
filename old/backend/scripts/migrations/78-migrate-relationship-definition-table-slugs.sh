#!/bin/sh
# Migration: aligns the table slug kept in the relationship definitions
# with the table's current slug (the rename left the old one).
# Idempotent: only rewrites a slug that differs; skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "78-migrate-relationship-definition-table-slugs" "$@"
