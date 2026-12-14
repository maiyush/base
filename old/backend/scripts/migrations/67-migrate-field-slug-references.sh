#!/bin/sh
# Migration: updates the field slug in relationship definitions,
# conditional fields and row-access (29 renamed and did not update them).
# Idempotent: skips if the marker is set; only writes a stale slug.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "67-migrate-field-slug-references" "$@"
