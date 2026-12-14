#!/bin/sh
# Migration: repair-owns-fk
# Restores the inline FKs of OWNS_FK (1:1/1:N) relationships that were erased
# by migration 23 when it wrongly recreated links. Deletes the links 23 created
# for those definitions after restoring the FKs. Idempotent via the marker
# MIGRATION_REPAIR_OWNS_FK_AT. Passes "$@" on to node.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "27-migrate-repair-owns-fk" "$@"
