#!/bin/sh
# Migration: creates the four per-tool capabilities and grants them, through
# $addToSet, to every group that already had MANAGE_TOOLS. Without it the update
# breaks the access of whoever already used the tools.
# Idempotent: skips if the marker is set; holds the marker before the seeder.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "53-migrate-grant-tool-capabilities" "$@"
