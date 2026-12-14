#!/bin/sh
# Migration: creates the USE_PASSWORD_VAULT capability and grants it to the groups of the
# people who already own or are members of some password channel. Without it the
# update closes the vault to whoever already used it.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "55-migrate-grant-password-vault" "$@"
