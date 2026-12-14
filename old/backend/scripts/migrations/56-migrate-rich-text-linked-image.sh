#!/bin/sh
# Migration: a linked image in rich text becomes an HTML block (line break in the anchor)
# Idempotent: skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "56-migrate-rich-text-linked-image" "$@"
