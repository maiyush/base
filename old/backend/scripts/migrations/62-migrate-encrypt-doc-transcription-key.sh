#!/bin/sh
# Migration: encrypts at rest the document transcription apiKey, which was
# in plain text in the collection. Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "62-migrate-encrypt-doc-transcription-key" "$@"
