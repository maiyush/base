#!/bin/sh
# Migration: gives the tables written before the Google Drive integration their
# empty `googleDriveFields` mapping. Tables that already saved one are not
# touched. Idempotent: a second run finds nothing to fill.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "93-migrate-table-google-drive-fields" "$@"
