#!/bin/sh
# Migration: writes users.email in lower case. An e-mail that collides with another account
# after normalization is listed and keeps the marker pending.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "69-migrate-user-email-lowercase" "$@"
