#!/bin/sh
# Migration: renames field slugs with special characters (legacy without `strict`)
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "29-migrate-sanitize-field-slugs" "$@"
