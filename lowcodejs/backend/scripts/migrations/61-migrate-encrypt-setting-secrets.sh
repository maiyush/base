#!/bin/sh
# Migration: encrypts at rest the six secrets of the Setting document, which were
# in plain text. Idempotent: skips if the marker is set, and only touches a value without `enc:`.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "61-migrate-encrypt-setting-secrets" "$@"
