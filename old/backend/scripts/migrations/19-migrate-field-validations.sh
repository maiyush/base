#!/bin/sh
# Migration: field-validations
# Backfills the `validations` array (default []) on the existing Field docs — the base of
# the single field validation layer (core/validations/*). Does not derive rules from
# `format` (the legacy one keeps validating). Idempotent via the marker
# MIGRATION_FIELD_VALIDATIONS_AT in the Setting singleton.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "19-migrate-field-validations" "$@"
