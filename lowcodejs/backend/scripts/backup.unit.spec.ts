import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * `backup.sh` never set a umask, so the
 * full database dumps and the `_storage` tarball came out 0644 in a 0755
 * directory, readable by any local account.
 */
const SCRIPT = join(import.meta.dirname, 'backup.sh')

/**
 * Runs the backup against a fake `docker` on the PATH: `exec ... mongodump`
 * and `exec ... tar` print a valid gzip, everything else just succeeds.
 */
function backup(): string {
  const root = mkdtempSync(join(tmpdir(), 'backup-'))
  const bin = join(root, 'bin')
  execFileSync('mkdir', ['-p', bin])
  const docker = join(bin, 'docker')
  writeFileSync(
    docker,
    [
      '#!/bin/sh',
      'case "$*" in',
      '  *mongodump*|*" tar "*) printf x | gzip -c ;;',
      '  *) cat >/dev/null 2>&1 || true ;;',
      'esac',
      '',
    ].join('\n'),
  )
  chmodSync(docker, 0o755)
  writeFileSync(join(root, '.env'), 'DB_PASSWORD=segredo\n')

  execFileSync('sh', ['-c', `umask 022 && sh ${SCRIPT}`], {
    cwd: root,
    stdio: 'pipe',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
  })

  return join(root, 'backups')
}

describe('backup.sh > file mode', () => {
  it('writes the backup directory and dumps for the owner only', () => {
    const dir = backup()

    expect(statSync(dir).mode & 0o777).toBe(0o700)
    const files = readdirSync(dir)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      expect(statSync(join(dir, file)).mode & 0o777).toBe(0o600)
    }
  })
})
