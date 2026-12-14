#!/bin/sh
# Migration: encrypts at rest the URL (with user and password) of the source connections
# of the installation import. Idempotent: skips if the marker is set, and only touches a value
# without `enc:`.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "77-migrate-encrypt-import-connection-url" "$@"
