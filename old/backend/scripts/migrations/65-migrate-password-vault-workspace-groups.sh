#!/bin/sh
# Migration: USE_PASSWORD_VAULT in the workspace membership groups of whoever
# has a channel (55 granted it in the installation plane).
# Idempotent: skips if the marker is set; $addToSet.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "65-migrate-password-vault-workspace-groups" "$@"
