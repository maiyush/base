#!/bin/sh
# Migration: the password vault module goes from `senhas` to `passwords`
# (extensionId, route and the menus that point to it).
# Idempotent: skips if the marker is set; the second pass does not find `senhas`.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "84-migrate-password-vault-extension-id" "$@"
