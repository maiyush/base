import { describe, expect, it } from 'vitest'

import StorageContentService from '#services/storage-content/storage-content.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * `backend.md` §5.4: the stored content is checked in `complete`, not just
 * the declared extension. An extension with a known signature requires bytes
 * of the same family; one without a signature (text) passes.
 */
const service = fromContainer<StorageContentService>(StorageContentService)

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const JPG = Buffer.from('ffd8ffe000104a46494600', 'hex')
const ZIP = Buffer.from('504b0304140000000800', 'hex')
const PDF = Buffer.from('%PDF-1.7\n')
const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
)

describe('StorageContentService.matchesDeclared', () => {
  it('accepts bytes of the declared family', async () => {
    expect(
      await service().matchesDeclared({ head: PNG, originalName: 'a.png' }),
    ).toBe(true)
    expect(
      await service().matchesDeclared({ head: JPG, originalName: 'a.jpeg' }),
    ).toBe(true)
    expect(
      await service().matchesDeclared({ head: PDF, originalName: 'a.pdf' }),
    ).toBe(true)
  })

  it('accepts a zip archive under an Office document extension', async () => {
    expect(
      await service().matchesDeclared({ head: ZIP, originalName: 'a.docx' }),
    ).toBe(true)
  })

  it('refuses a .png with SVG bytes', async () => {
    expect(
      await service().matchesDeclared({ head: SVG, originalName: 'a.png' }),
    ).toBe(false)
  })

  it('refuses a .pdf with bytes of another format', async () => {
    expect(
      await service().matchesDeclared({ head: PNG, originalName: 'a.pdf' }),
    ).toBe(false)
  })

  it('lets an extension without a signature (text) pass', async () => {
    expect(
      await service().matchesDeclared({
        head: Buffer.from('nome;idade'),
        originalName: 'a.csv',
      }),
    ).toBe(true)
  })
})
