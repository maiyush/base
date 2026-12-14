#!/bin/sh
# Migration: rebuilds the `_schema` of the table that owns the FK of a 1:N/1:1 relationship
# created before 2.29 and removes the list written in the FK (`[id]` -> id, `[]` -> null).
# Idempotent: a table with the right schema and an already single FK stay as they are.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "85-migrate-rebuild-relationship-fk-schema" "$@"
