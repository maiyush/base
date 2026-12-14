#!/bin/sh
# Migration: trims the spaces at the ends of `name` in users, user-groups, tables and
# menus (the user " registered" came before "A" in the list).
# Idempotent: only touches a name with spaces at the ends; skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "73-migrate-trim-entity-names" "$@"
