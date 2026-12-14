#!/bin/sh
# Migration: splits the Setting singleton into an instance document (setup +
# markers) and a configuration document of the default workspace. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "39-migrate-default-workspace-settings" "$@"
