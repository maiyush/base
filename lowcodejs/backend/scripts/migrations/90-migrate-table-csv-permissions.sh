#!/bin/sh
# Migration: "Baixar CSV" and "Enviar CSV" become table actions. Copies the
# VIEW_ROW/CREATE_ROW bindings and grants the new capabilities to the groups
# that have the source ones. Idempotent: it only adds what is missing.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "90-migrate-table-csv-permissions" "$@"
