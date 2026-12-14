#!/bin/sh
# Migration: system group names in Portuguese (Administrador, Gerente,
# Registrado). Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "71-migrate-system-group-names-pt" "$@"
