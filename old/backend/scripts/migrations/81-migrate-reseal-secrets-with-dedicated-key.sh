#!/bin/sh
# Migration: re-encrypts with PASSWORDS_ENCRYPTION_KEY what was encrypted with the
# previous key (PASSWORDS_ENCRYPTION_KEY_PREVIOUS, or the COOKIE_SECRET from before).
# Idempotent: skips if the marker is set; an unreadable field leaves the marker pending.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "81-migrate-reseal-secrets-with-dedicated-key" "$@"
