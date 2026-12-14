#!/bin/sh
# Migration: grants "Baixar CSV" and "Enviar CSV" to the system groups that have
# VIEW_ROW/CREATE_ROW and missed them in migration 90. Custom groups are not
# touched. Idempotent: it only adds what is missing.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "92-migrate-system-groups-csv-capabilities" "$@"
