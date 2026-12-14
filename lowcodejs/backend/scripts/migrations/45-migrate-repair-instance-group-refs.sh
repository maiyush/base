#!/bin/sh
# Migration: returns the account groups to the installation plane (and the
# membership ones to the workspace's own). Repairs the damage of the removed batch 30-33,
# which stamped the installation groups with the workspace and left `user.group`
# pointing to them -- which zeroes the instance closure, silently.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "45-migrate-repair-instance-group-refs" "$@"
