#!/bin/sh
# Migration: backfill-row-slugs
# Generates sharedRowSlug for old records of tables with rowSlugFieldId
# configured, enabling the friendly URL (/tables/:slug/:rowSlug) on the
# retroactive records. Idempotent: skips if the MIGRATION_ROW_SLUG_BACKFILL_AT marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "08-migrate-backfill-row-slugs" "$@"
