#!/bin/sh
# Full backup of a LowCodeJS installation: both databases and the files.
#
# **All three together, and not only Mongo.** A dump without `_storage` restores a
# system in which every attachment points to a file that does not exist — the
# `Storage` documents come back, the bytes do not. That is what happened in a real
# migration: the cards came, the attachments were orphaned.
#
# Do not use the application's export/import to migrate an installation. It does not
# carry the `Storage` documents nor preserve the user ObjectIds embedded
# in the comment subdocuments; `mongodump` preserves them, because nothing is
# reserialized.
#
#   ./backend/scripts/backup.sh              # uses the .env of the current directory
#   BACKUP_DIR=/mnt/ssd/bkp ./backend/scripts/backup.sh
#   KEEP_DAYS=30 ./backend/scripts/backup.sh
#   BACKUP_UMASK=027 ./backend/scripts/backup.sh  # the group reads (default 077: owner only)
#   # docker-compose.oficial.yml uses other container names:
#   MONGO_CONTAINER=lowcodejs-mongo API_CONTAINER=lowcodejs-api \
#     POSTGRES_CONTAINER=lowcodejs-postgres ./backend/scripts/backup.sh
#
# Suggested cron (03:17, every day):
#   17 3 * * * cd /path/to/the/installation && ./backend/scripts/backup.sh >> \
#     /var/log/lowcodejs-backup.log 2>&1
set -eu

# The dump carries the whole system database (password hashes, Setting secrets) and
# the tarball every attachment: with the common umask (022, also cron's) the directory and
# files were born readable by any local account (SCAN-F79). Whoever syncs
# the backups with another user of the group loosens it with BACKUP_UMASK=027.
umask "${BACKUP_UMASK:-077}"

APP_DIR="${APP_DIR:-$(pwd)}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
MONGO_CONTAINER="${MONGO_CONTAINER:-low-code-js-mongo}"
API_CONTAINER="${API_CONTAINER:-low-code-js-api}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-low-code-js-postgres}"

[ -f "$APP_DIR/.env" ] || { echo "erro: $APP_DIR/.env não encontrado" >&2; exit 1; }

set -a
. "$APP_DIR/.env"
set +a

# The same defaults as the composes: an installation that relies on them does not have the
# variables in the .env, and `set -u` would abort here.
DB_USERNAME="${DB_USERNAME:-lowcodejs}"
DB_DATABASE="${DB_DATABASE:-lowcodejs}"
DB_DATA_DATABASE="${DB_DATA_DATABASE:-lowcodejs_data}"
DATA_POSTGRES_URL="${DATA_POSTGRES_URL:-}"
DATA_POSTGRES_USER="${DATA_POSTGRES_USER:-lowcodejs}"
DATA_POSTGRES_DB="${DATA_POSTGRES_DB:-lowcodejs_data}"

mkdir -p "$BACKUP_DIR"
timestamp="$(date +%Y%m%d-%H%M%S)"

# The password does not go in argv: `--password` shows up in the `ps` of the host and of the
# container. It goes into a mongodump config file (YAML), created with umask
# 077 inside the container and deleted on exit.
MONGO_CONFIG=/tmp/.lowcodejs-mongodump.yml
limpar_config() {
  docker exec "$MONGO_CONTAINER" rm -f "$MONGO_CONFIG" 2>/dev/null || true
}
trap limpar_config EXIT INT TERM

# Single-quoted YAML: the only thing to escape is the quote itself.
senha_yaml="$(printf '%s' "$DB_PASSWORD" | sed "s/'/''/g")"
printf "password: '%s'\n" "$senha_yaml" |
  docker exec -i "$MONGO_CONTAINER" sh -c "umask 077 && cat > $MONGO_CONFIG"

dump() {
  # $1 = file suffix; the rest = mongodump namespace filter
  sufixo="$1"
  shift
  docker exec "$MONGO_CONTAINER" mongodump \
    --config "$MONGO_CONFIG" \
    --username "$DB_USERNAME" \
    --authenticationDatabase admin \
    "$@" \
    --archive \
    --gzip > "$BACKUP_DIR/lowcodejs-$sufixo-$timestamp.archive.gz"
}

echo "==> banco do sistema ($DB_DATABASE)"
dump mongo --db "$DB_DATABASE"

# One data database per workspace: the default uses `DB_DATA_DATABASE`, each
# new workspace `${DB_DATA_DATABASE}_<slug>`. Dumping only the first left
# every workspace created later out of the backup.
echo "==> bancos de dados dinamicos ($DB_DATA_DATABASE e ${DB_DATA_DATABASE}_*)"
dump data \
  --nsInclude "$DB_DATA_DATABASE.*" \
  --nsInclude "${DB_DATA_DATABASE}_*.*"

# An installation that chose Postgres for the data tables: the records
# live there (one schema per workspace, all in the same database). Through the container's
# local connection, which the official image entrypoint allows without a password.
if [ -n "$DATA_POSTGRES_URL" ]; then
  echo "==> Postgres das tabelas de dados ($DATA_POSTGRES_DB)"
  docker exec "$POSTGRES_CONTAINER" pg_dump \
    --username "$DATA_POSTGRES_USER" \
    --dbname "$DATA_POSTGRES_DB" \
    --format custom \
    --compress 6 > "$BACKUP_DIR/lowcodejs-postgres-$timestamp.dump"
fi

# `_storage` is what carries the attachments. It comes out of the container to pick the real
# volume, whether a bind mount or a named volume.
echo "==> arquivos (_storage)"
docker exec "$API_CONTAINER" tar czf - -C /app _storage \
  > "$BACKUP_DIR/lowcodejs-storage-$timestamp.tar.gz"

# **An unverified backup is not a backup.** A truncated gzip only reveals itself at
# restore time, which is the worst possible time.
echo "==> conferindo integridade"
verificar() {
  case "$1" in
    *.dump) docker exec -i "$POSTGRES_CONTAINER" pg_restore --list < "$1" >/dev/null 2>&1 ;;
    *) gzip -t "$1" 2>/dev/null ;;
  esac
}
falhou=0
for f in "$BACKUP_DIR"/*"$timestamp"*.gz "$BACKUP_DIR"/*"$timestamp"*.dump; do
  [ -e "$f" ] || continue
  if verificar "$f"; then
    echo "    ok  $(basename "$f")  $(du -h "$f" | cut -f1)"
  else
    echo "    CORROMPIDO  $(basename "$f")" >&2
    falhou=1
  fi
done

[ "$falhou" -eq 0 ] || { echo "erro: backup corrompido, nada foi rotacionado" >&2; exit 1; }

# The rotation only runs after the verification: deleting the old backup because of a
# new one that is no good is like having no backup at all.
find "$BACKUP_DIR" -type f \( -name 'lowcodejs-*.gz' -o -name 'lowcodejs-*.dump' \) \
  -mtime +"$KEEP_DAYS" -delete

echo "==> pronto: $BACKUP_DIR (retenção de $KEEP_DAYS dias)"
