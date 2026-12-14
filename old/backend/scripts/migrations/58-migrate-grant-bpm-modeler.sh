#!/bin/sh
# Migration: creates the USE_BPM_MODELER capability and grants it to the groups that already
# have USE_CLONE_TABLE (whoever creates tables through the tool).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "58-migrate-grant-bpm-modeler" "$@"
