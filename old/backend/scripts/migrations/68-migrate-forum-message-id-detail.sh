#!/bin/sh
# Migration: opens in the detail the forums' `mensagem-id` subfield, which the
# model created NOBODY and vanished from the response for whoever is not privileged.
# Idempotent: skips if the marker is set; only touches detail NOBODY.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "68-migrate-forum-message-id-detail" "$@"
