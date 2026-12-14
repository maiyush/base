#!/bin/sh
# Migration: restores the `slots` that 05 wiped on the extensions, from the
# stored manifest (`manifestSnapshot.placement.slots`).
# Idempotent: only touches an extension with empty `slots` whose manifest declares a slot.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "86-migrate-restore-extension-slots" "$@"
