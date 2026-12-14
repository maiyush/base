#!/bin/sh
# Migration: native-fields (table + groups)
# Ensures the native fields at the table root level (FIELD_NATIVE_LIST) and in each
# FIELD_GROUP subtable (FIELD_GROUP_NATIVE_LIST), including the audit ones
# updatedAt and updater. Versioned marker MIGRATION_NATIVE_FIELDS_AT.
# Idempotent: checks presence by slug before inserting.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "02-migrate-group-native-fields" "$@"
