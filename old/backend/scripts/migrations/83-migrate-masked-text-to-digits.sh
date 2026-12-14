#!/bin/sh
# Migration: CPF, CNPJ and phone written as digits only (6.106). Rewrites
# the masked value of the rows on both drivers (Mongo and Postgres).
# Idempotent: a row already in digits stays out; a table in error leaves the marker
# pending.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "83-migrate-masked-text-to-digits" "$@"
