#!/bin/sh
# Migration: dual-connection
# Copies dynamic collections from the system DB (DB_DATABASE) to the data DB (DB_DATA_DATABASE).
# Enables the split into 2 databases (system + data).
# Idempotent: skips if the MIGRATION_DUAL_CONNECTION_AT marker is already set in the Setting.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "01-migrate-dual-connection" "$@"
