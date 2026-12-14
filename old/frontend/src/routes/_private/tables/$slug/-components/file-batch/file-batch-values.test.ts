import { describe, expect, it } from 'vitest'

import { fileBatchRejection } from './file-batch-values'

function fileOf(name: string, size: number): File {
  return new File([new Uint8Array(size)], name)
}

describe('fileBatchRejection', () => {
  const limits = { accepted: ['png', '.PDF'], maxSize: 10 }

  it('rejects an extension outside the list before the upload', () => {
    expect(fileBatchRejection(fileOf('notas.txt', 1), limits)).toMatch(
      /não aceito/,
    )
  })

  it('accepts a listed extension regardless of case or dot', () => {
    expect(fileBatchRejection(fileOf('foto.PNG', 1), limits)).toBeNull()
    expect(fileBatchRejection(fileOf('doc.pdf', 1), limits)).toBeNull()
  })

  it('rejects a file over the size', () => {
    expect(fileBatchRejection(fileOf('foto.png', 11), limits)).toMatch(
      /acima de/,
    )
  })

  it('an empty list accepts any type', () => {
    expect(
      fileBatchRejection(fileOf('x.txt', 1), { accepted: [], maxSize: 0 }),
    ).toBeNull()
  })
})
