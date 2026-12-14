#!/bin/sh
# Migration: row-access default levels in English (INTERNO -> INTERNAL,
# RESTRITO -> RESTRICTED, SIGILOSO -> CONFIDENTIAL) in the settings, the options
# of the visibility field and the rows.
# Idempotent: the second pass finds no old value.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "88-migrate-row-access-levels-english" "$@"
