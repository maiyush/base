#!/bin/sh
# Migration: creates the unique index on users.email, after checking there is no
# duplicate written. With a duplicate, lists the conflicts and keeps the marker
# pending (the index is not created and the boot does not break).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "54-migrate-user-email-unique" "$@"
