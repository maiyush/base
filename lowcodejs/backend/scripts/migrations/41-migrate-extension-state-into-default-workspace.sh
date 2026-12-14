#!/bin/sh
# Migration: moves enabled/tableScope/tableSettings from the extension document (which
# belongs to the installation) to a state document of the default workspace, and returns the
# catalog to the factory default. Runs after 36. Idempotent: skips if the marker
# is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "41-migrate-extension-state-into-default-workspace" "$@"
