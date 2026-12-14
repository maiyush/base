#!/bin/sh
# Migration: copies to the data database the rows of the tables that were in the
# trash when 01 ran (01 skipped them; they remain in the system database).
# Idempotent: skips if the marker is set; only copies to an empty destination.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "66-migrate-dual-connection-trashed-tables" "$@"
