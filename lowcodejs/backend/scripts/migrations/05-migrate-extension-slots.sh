#!/bin/sh
# Migration: extension-slots
# Renames the `slot` field to `slots` (array) in extension documents.
# Needed after the extensions API refactor.
# Idempotent: skips if the marker is already set in the Setting.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "05-migrate-extension-slots" "$@"
