import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'

import { useTempLocalStorage } from '#tests/unit-fixtures'

/**
 * The migration between drivers read each whole file into a Buffer before
 * writing to the target. The driver gained the streamed write it now uses.
 */

const openStorage = useTempLocalStorage('lcjs-stream-', (root) => ({
  localPath: (): string => root,
  localFilePath: (filename: string): string => join(root, filename),
}))

describe('local storage > streamed write', () => {
  it('writes the stream body to the file path, creating the folder', async () => {
    const { root, local } = await openStorage()

    const chunks = [Buffer.from('ola, '), Buffer.from('mundo')]
    const written = await local.writeStream(
      'ambiente/arquivo.txt',
      Readable.from(chunks),
      'text/plain',
      10,
    )

    const path = join(root, 'ambiente/arquivo.txt')
    expect(written.size).toBe(10)
    expect(await readFile(path, 'utf-8')).toBe('ola, mundo')
    expect(dirname(path)).toBe(join(root, 'ambiente'))
  })
})
