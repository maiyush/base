#!/bin/sh
# Migration: legacy rich text (Markdown and HTML) becomes the Tiptap JSON
# document in the rows, fields.htmlContent, tables.description and menus.html.
# Idempotent: a value that already is a document stays as is.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "89-migrate-rich-text-to-tiptap-json" "$@"
