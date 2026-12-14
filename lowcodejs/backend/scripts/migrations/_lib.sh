#!/bin/sh
# Common helper of the migration wrappers. It is NOT a migration — it is *sourced*
# by the sibling .sh files (`. "$(dirname "$0")/_lib.sh"`) and by `scripts/migrate.sh`,
# whose loop skips `_*` files, so this file never runs on its own.
#
# Provides:
#   runas <cmd...>        — runs as the non-root user 1000:1000 (su-exec) if
#                           available; otherwise, directly (and warns if root).
#   run_migration <name>  — resolves MIGRATION_DIR (/app in the container or a relative
#                           path in dev) and invokes the sibling .ts through SWC (or the
#                           compiled .js). Passes the extra args ("$@") on to node.

# Root without su-exec goes on as root: migration and seeder with more privilege than
# the server. Warns once per chain; the exported flag reaches the child
# wrappers of `migrate.sh`, which calls it before the loop.
warn_if_root_without_su_exec() {
  if [ "$(id -u)" = "0" ] && [ -z "${RUNAS_ROOT_WARNED:-}" ] &&
    ! command -v su-exec >/dev/null 2>&1; then
    echo "⚠ Rodando como root sem su-exec: migrations e seeders nao descem para 1000:1000." >&2
    RUNAS_ROOT_WARNED=1
    export RUNAS_ROOT_WARNED
  fi
}

runas() {
  if [ "$(id -u)" = "0" ] && command -v su-exec >/dev/null 2>&1; then
    su-exec 1000:1000 "$@"
  else
    warn_if_root_without_su_exec
    "$@"
  fi
}

run_migration() {
  # $1 = basename of the TS/JS file without extension (e.g. "27-migrate-repair-owns-fk")
  name="$1"
  shift

  script_dir="$(cd "$(dirname "$0")" && pwd)"
  if [ -d "/app/database/migrations" ]; then
    migration_dir="/app/database/migrations"
  else
    migration_dir="$(cd "$script_dir/../../database/migrations" && pwd)"
  fi

  if [ -f "$migration_dir/$name.ts" ]; then
    runas node --import @swc-node/register/esm-register "$migration_dir/$name.ts" "$@"
  else
    runas node "$migration_dir/$name.js" "$@"
  fi
}
