#!/bin/sh
set -e

# Entrypoint of the API image (_standards/tooling.md §8.2, DECISIONS #245): the only
# thing that runs as root. A `_storage/` volume that came from another version keeps
# its old owner (it was 1001 before the image moved to `node`, 1000), and Docker only
# copies the image owner into an empty volume
# (https://docs.docker.com/engine/storage/volumes/). Without this, every upload is
# EACCES. Migrations and seeders stay out, in `scripts/migrate.sh` (DECISIONS #74).
chown -R node:node /app/_storage

# `exec`, not a child: the server becomes PID 1 as `node` and gets the signals
# (https://github.com/ncopa/su-exec).
exec su-exec node "$@"
