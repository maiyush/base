#!/bin/sh
# Syncs the Postgres schema with the low-code tables (no-op outside
# a Postgres installation). Runs on boot, after the Mongo migrations.
set -e
. "$(dirname "$0")/../migrations/_lib.sh"

script_dir="$(cd "$(dirname "$0")" && pwd)"
if [ -d "/app/database/postgres" ]; then
  dir="/app/database/postgres"
else
  dir="$(cd "$script_dir/../../database/postgres" && pwd)"
fi

if [ -f "$dir/sync-data-schema.ts" ]; then
  runas node --import @swc-node/register/esm-register "$dir/sync-data-schema.ts" "$@"
else
  runas node "$dir/sync-data-schema.js" "$@"
fi
