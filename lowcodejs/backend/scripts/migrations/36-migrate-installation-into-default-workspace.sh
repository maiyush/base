#!/bin/sh
# Migration: converts the existing installation into the default workspace. Name and slug come
# from SYSTEM_NAME; the database and storage prefix are the installation's own, which
# makes the conversion move no data. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "36-migrate-installation-into-default-workspace" "$@"
