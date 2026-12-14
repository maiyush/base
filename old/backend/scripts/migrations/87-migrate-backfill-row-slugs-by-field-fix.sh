#!/bin/sh
# Migration: fills the null `sharedRowSlug` of the rows from the table's slug
# field, which 72 did not do (it looked up the fields with the `_id` as text).
# Idempotent: a row with a slug is not touched.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "87-migrate-backfill-row-slugs-by-field-fix" "$@"
