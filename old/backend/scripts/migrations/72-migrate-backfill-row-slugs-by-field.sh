#!/bin/sh
# Migration: fills the null sharedRowSlug of the rows of tables that already have a slug
# field (or a title). Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "72-migrate-backfill-row-slugs-by-field" "$@"
