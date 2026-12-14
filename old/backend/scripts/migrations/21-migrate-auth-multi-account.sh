#!/bin/sh
# Migration: auth-multi-account
# Marker only (no-op): multi-account sessions are 100% based on indexed cookies
# (accessToken_<id>/refreshToken_<id> + activeAccountId) — there is no persisted field
# on User nor a collection to migrate. Records the MIGRATION_AUTH_MULTI_ACCOUNT_AT marker
# only to keep the version trail complete.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "21-migrate-auth-multi-account" "$@"
