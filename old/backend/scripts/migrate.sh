#!/bin/sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Migrations, seeders and the Postgres data schema, apart from the server
# (DECISIONS #38 and #74, tooling.md §8.2). The image only starts the server;
# this runs on its own: the compose `migrate` service, before the API, or the
# Coolify *Post-deployment command* `sh scripts/migrate.sh`, in the new
# container. Not the Coolify *Pre-deployment*: it runs in the container being
# replaced, so a new migration would wait for the next deploy. The app root is
# one level above this script.
SCRIPT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

chown -R 1000:1000 "$SCRIPT_DIR/_storage" 2>/dev/null || true

# `runas` (drops to 1000 only when started as root; the image already runs as
# 1000, `node`) comes from the same helper the migration wrappers source.
. "$SCRIPT_DIR/scripts/migrations/_lib.sh"
warn_if_root_without_su_exec

# `sh scripts/migrate.sh --force` reruns EVERY migration ignoring the marker;
# without it, runs as usual. Each .sh passes "$@" on to node.
FORCE_FLAG=""
if [ "$1" = "--force" ]; then
  FORCE_FLAG="--force"
  shift
fi

echo "🚀 Preparando o banco de dados"
echo ""
echo "Migrations"
# Plain `sh`, not `runas`: the .sh wrapper only locates and dispatches (sources
# `_lib.sh` + `run_migration`), which already calls `runas node ...` internally to
# run the migration itself as 1000. Wrapping the dispatch in `runas` too
# drops to 1000 before getting there -- and the inner `su-exec` fails
# (`setgroups: Operation not permitted`), because setgroups requires root and the
# process is no longer root. A single `runas` in the chain, the inner one.
for script in "$SCRIPT_DIR/scripts/migrations"/*.sh; do
  # Skips helpers/partials (`_lib.sh` etc) — they are not migrations, they are sourced.
  case "$(basename "$script")" in _*) continue ;; esac
  sh "$script" $FORCE_FLAG
done
echo "✓ Migrations concluídas"
echo ""

echo "Seeders"
if [ -f "$SCRIPT_DIR/database/seeders/main.ts" ]; then
  runas pnpm --silent seed
else
  runas node "$SCRIPT_DIR/database/seeders/main.js"
fi

# Postgres installation: brings up the schema of the data tables before the
# server (no-op on Mongo or without DATA_POSTGRES_URL). Same dispatch as the
# migrations: the wrapper calls `runas node` internally.
echo ""
echo "Schema Postgres"
sh "$SCRIPT_DIR/scripts/postgres/sync-data-schema.sh"

