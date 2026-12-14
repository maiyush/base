#!/bin/sh
# Migration: writes users.locale = pt-BR on the account without a language (expand, migrate,
# contract; the field becomes required in the next deploy).
# Idempotent: skips if the marker is set; only touches the account without a locale.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "82-migrate-backfill-user-locale" "$@"
