#!/bin/sh
# Migration: stamps the old storage documents with status UPLOADED and
# optimization done, now that the model has the multipart upload life cycle.
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "43-migrate-storage-multipart-fields" "$@"
