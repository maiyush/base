#!/bin/sh
# Migration: menu-visibility
# Sets visibility=PUBLIC on the existing menus (legacy: visible to everyone).
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "11-migrate-menu-visibility" "$@"
