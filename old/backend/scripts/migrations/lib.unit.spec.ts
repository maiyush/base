import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * `runas` of `scripts/migrations/_lib.sh`: without `su-exec` in the image, whoever
 * started as root went on as root, silently -- migration and seeder running with
 * more privilege than the server, without anybody knowing.
 */
const LIB = join(import.meta.dirname, '_lib.sh')

/** Runs `runas echo ok` with a fake `id -u` and without `su-exec` on the PATH. */
function runas(uid: string): { stdout: string; stderr: string } {
  const bin = mkdtempSync(join(tmpdir(), 'runas-'))
  const id = join(bin, 'id')
  writeFileSync(id, `#!/bin/sh\necho ${uid}\n`)
  chmodSync(id, 0o755)

  const result = spawnSync('sh', ['-c', `. ${LIB} && runas echo ok`], {
    encoding: 'utf-8',
    env: { PATH: `${bin}:/usr/bin:/bin` },
  })
  return { stdout: result.stdout, stderr: result.stderr }
}

describe('_lib.sh runas', () => {
  it('warns when it goes on as root for lack of su-exec', () => {
    const { stdout, stderr } = runas('0')

    expect(stdout.trim()).toBe('ok')
    expect(stderr).toMatch(/root/)
  })

  it('stays silent when it is no longer root', () => {
    const { stdout, stderr } = runas('1000')

    expect(stdout.trim()).toBe('ok')
    expect(stderr).toBe('')
  })
})
