#!/bin/sh
# Migration: stamps DATA_DRIVER='mongo' on the installation that finished the setup
# before the wizard offered the choice. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "60-migrate-data-driver-mongo" "$@"
