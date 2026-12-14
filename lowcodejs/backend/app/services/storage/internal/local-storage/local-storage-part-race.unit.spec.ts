import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'

import { describe, expect, it } from 'vitest'

import { useTempLocalStorage } from '#tests/unit-fixtures'

/**
 * Two in-flight PUTs of the same part wrote to the same `N.writing`, interleaving
 * bytes: the stored part matched the ETag of neither of the two.
 */

const openStorage = useTempLocalStorage('lcjs-part-', (root) => ({
  localUploadPath: (uploadId: string): string => join(root, uploadId),
}))

/** A body that delivers the bytes little by little, so the two PUTs cross. */
function slowBody(byte: string): Readable {
  return Readable.from(
    (async function* (): AsyncGenerator<Buffer> {
      for (let i = 0; i < 5; i += 1) {
        await sleep(5)
        yield Buffer.from(byte.repeat(1024))
      }
    })(),
  )
}

describe('local storage > part sent twice at the same time', () => {
  it('a single part stays, whole, with the ETag of the winner', async () => {
    const { root, local } = await openStorage()
    await mkdir(join(root, 'u1'))

    const results = await Promise.allSettled([
      local.receiveUploadPart({
        uploadId: 'u1',
        partNumber: 1,
        body: slowBody('a'),
      }),
      local.receiveUploadPart({
        uploadId: 'u1',
        partNumber: 1,
        body: slowBody('b'),
      }),
    ])

    const parts = (await readdir(join(root, 'u1'))).filter((entry) =>
      entry.endsWith('.part'),
    )
    const winners = results.filter((result) => result.status === 'fulfilled')

    expect(parts).toHaveLength(1)
    expect(winners).toHaveLength(1)
    const [winner] = winners
    if (winner?.status !== 'fulfilled') throw new Error('sem vencedor')
    expect(parts[0]).toBe(`1.${winner.value.eTag}.part`)
    expect(winner.value.size).toBe(5 * 1024)

    // What stayed on disk is what the ETag says: nothing interleaved.
    const stored = await readFile(join(root, 'u1', parts[0] ?? ''))
    expect(createHash('md5').update(stored).digest('hex')).toBe(
      winner.value.eTag,
    )
  })
})
