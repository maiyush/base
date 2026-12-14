#!/bin/sh
# Migration: unlocks the `lista` field of the KANBAN tables created from the template,
# which was born locked and prevented creating, renaming, coloring and reordering columns.
# Idempotent: the filter only picks a field that is still locked; skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "76-migrate-unlock-kanban-list" "$@"
