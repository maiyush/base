#!/bin/sh
# Migration: swaps the REPOSITORY_URL written with the site address for the API one.
# Only matches the exact old value; an address chosen by the operator stays intact.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "44-migrate-repository-default-url" "$@"
