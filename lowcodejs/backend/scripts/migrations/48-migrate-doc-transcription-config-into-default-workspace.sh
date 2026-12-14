#!/bin/sh
# Migration: moves the document transcriber config from the installation to the
# default workspace, swapping the fixed "singleton" _id for the workspace id, now
# that the model got the workspaceScope plugin. Runs after 36.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "48-migrate-doc-transcription-config-into-default-workspace" "$@"
