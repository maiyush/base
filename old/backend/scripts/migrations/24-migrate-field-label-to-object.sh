#!/bin/sh
# Migration: field label from string → per-context object {list,filter,form,detail}
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "24-migrate-field-label-to-object" "$@"
