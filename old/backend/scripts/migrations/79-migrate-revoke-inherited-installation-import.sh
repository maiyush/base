#!/bin/sh
# Migration: removes USE_INSTALLATION_IMPORT from every group that inherited it from
# MANAGE_TOOLS through 53, except MASTER and ADMINISTRATOR.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "79-migrate-revoke-inherited-installation-import" "$@"
