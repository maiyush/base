#!/bin/sh
# Migration: native fields (Criador, Criado em...) to the end of
# fieldOrderList/Form/Filter/Detail of the existing tables, only when the order
# is still the factory one (every native field before the user's fields).
# Idempotent: on the second pass the native fields are already at the end; skips if the marker is set.
set -e
. "$(dirname "$0")/_lib.sh"
run_migration "75-migrate-native-fields-last" "$@"
