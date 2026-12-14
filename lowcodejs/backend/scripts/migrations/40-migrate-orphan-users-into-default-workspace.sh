#!/bin/sh
# Migration: adopts into the default workspace the accounts left without any
# membership (created by POST /users after 36). Runs after 38, which
# remapped the groups. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "40-migrate-orphan-users-into-default-workspace" "$@"
