#!/bin/sh
# Migration: legacy rich text content converted from HTML to markdown
# Idempotent: skips if the marker is set; the converted value no longer has a block tag.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "57-migrate-rich-text-html-to-markdown" "$@"
