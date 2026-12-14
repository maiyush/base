/// <reference types="vite/client" />
import { readFileSync } from 'node:fs'

import {
  FIELD_TYPE,
  ArchiveEntries,
  TitleFields,
  ROW_FILE_BATCH_MAX_BYTES,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { OpenArchive } from '#services/archive-reader/archive-reader.service'
import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The pure logic of the file batch, plus the choice of the title field.
 *
 * It starts nothing: no Mongo, no kernel, no Redis. The `.zip` reader operates
 * on a buffer, and both field choices are pure functions.
 *
 * It exists because every regression here is **silent**. A dotfile that becomes a
 * record raises no error at all -- it becomes a `.DS_Store` in the customer
 * listing. A decompression cap that stops holding does not show until someone
 * uploads a zip-bomb. And the order of the title steps, if inverted, rewrites the
 * `sharedRowSlug` of whoever already shared the link.
 */

const FIXTURE = new URL(
  '../../../tests/fixtures/attachments-batch.zip',
  import.meta.url,
)

function archive(): Buffer {
  return readFileSync(FIXTURE)
}

// The real graph, through the same production registry (`di-registry`).
const reader = fromContainer<ArchiveReaderService>(ArchiveReaderService)

/** The open `.zip`; the refusal becomes a test failure with its `code`. */
async function open(buffer: Buffer): Promise<OpenArchive> {
  const opened = await reader().open(buffer)
  if (opened.isLeft()) throw new Error(opened.value.code)
  return opened.value
}

/** The entry content, or the refusal `code` as a string. */
async function read(
  opened: OpenArchive,
  path: string,
  maxBytes: number,
): Promise<Buffer | string> {
  const content = await opened.read(path, maxBytes)
  if (content.isLeft()) return content.value.code
  return content.value
}

/** A field in the minimal shape `TitleFields.pick` consumes. */
type TitleCandidate = {
  _id: string
  slug: string
  type: string
  native: boolean
  trashed: boolean
}

function field(overrides: Partial<TitleCandidate>): TitleCandidate {
  return {
    _id: 'id',
    slug: 'slug',
    type: FIELD_TYPE.TEXT_SHORT,
    native: false,
    trashed: false,
    ...overrides,
  }
}

describe('archive-reader > open', () => {
  it('finds the four useful files and no directory', async () => {
    const { entries } = await open(archive())

    expect(entries).toHaveLength(4)
    expect(entries.map((entry) => entry.name).sort()).toEqual([
      'contrato.pdf',
      'foto.png',
      'nota fiscal 2024.txt',
      'relatorio.docx',
    ])
  })

  it('flattens the tree: depth changes nothing', async () => {
    const { entries } = await open(archive())
    const deep = entries.find((entry) => entry.name === 'relatorio.docx')

    expect(deep?.path).toBe('sub/pasta/relatorio.docx')
    expect(deep?.name).toBe('relatorio.docx')
  })

  it('discards __MACOSX, .DS_Store and dotfiles', async () => {
    const { entries } = await open(archive())
    const paths = entries.map((entry) => entry.path)

    expect(paths).not.toContain('__MACOSX/._contrato.pdf')
    expect(paths).not.toContain('.DS_Store')
    expect(paths).not.toContain('sub/.gitkeep')
  })

  it('refuses what is not a zip as ARCHIVE_INVALID', async () => {
    const opened = await reader().open(Buffer.from('isto nao e um zip'))

    expect(opened.isLeft()).toBe(true)
    expect(opened.value).toEqual({ code: 'ARCHIVE_INVALID' })
  })
})

describe('archive-reader > read', () => {
  it('returns the entry content, at any depth', async () => {
    const opened = await open(archive())
    const content = await read(
      opened,
      'sub/nota fiscal 2024.txt',
      ROW_FILE_BATCH_MAX_BYTES,
    )

    expect(content.toString()).toBe('nota fiscal')
  })

  it('reads several entries from the same `open`, without reopening the file', async () => {
    // The reason `open` returns a handle: with loose `list()`/`extract()`, a
    // batch of 500 files would reopen the same buffer of up to 100 MB 500 times.
    const opened = await open(archive())

    const first = await read(opened, 'contrato.pdf', ROW_FILE_BATCH_MAX_BYTES)
    const second = await read(opened, 'foto.png', ROW_FILE_BATCH_MAX_BYTES)

    expect(Buffer.isBuffer(first)).toBe(true)
    expect(Buffer.isBuffer(second)).toBe(true)

    expect(first.length).toBeGreaterThan(0)
    expect(second.length).toBeGreaterThan(0)
  })

  it('stops at the cap during the read, not by the header', async () => {
    // The fixture `.pdf` has ~218 bytes; the cap of 10 refuses in the middle of the
    // stream. It is the proof that the zip-bomb guard does not trust the
    // `uncompressedSize`, which whoever builds the file writes.
    const opened = await open(archive())

    expect(await read(opened, 'contrato.pdf', 10)).toBe(
      'ARCHIVE_ENTRY_TOO_LARGE',
    )
  })

  it('refuses an entry that does not exist', async () => {
    const opened = await open(archive())

    expect(await read(opened, 'nao-existe.pdf', ROW_FILE_BATCH_MAX_BYTES)).toBe(
      'ARCHIVE_ENTRY_NOT_FOUND',
    )
  })
})

describe('ArchiveEntries.isIgnored', () => {
  it('ignores directories, Finder junk and dotfiles; keeps the rest', () => {
    expect(ArchiveEntries.isIgnored('pasta/')).toBe(true)
    expect(ArchiveEntries.isIgnored('__MACOSX/._a.pdf')).toBe(true)
    expect(ArchiveEntries.isIgnored('sub/__MACOSX/._a.pdf')).toBe(true)
    expect(ArchiveEntries.isIgnored('.DS_Store')).toBe(true)
    expect(ArchiveEntries.isIgnored('sub/.gitkeep')).toBe(true)

    expect(ArchiveEntries.isIgnored('contrato.pdf')).toBe(false)
    expect(ArchiveEntries.isIgnored('sub/pasta/a.docx')).toBe(false)
  })
})

describe('ArchiveEntries.defaultTitle', () => {
  it('removes the extension and the path', () => {
    expect(ArchiveEntries.defaultTitle('sub/pasta/relatorio.docx')).toBe(
      'relatorio',
    )
    expect(ArchiveEntries.defaultTitle('nota fiscal 2024.txt')).toBe(
      'nota fiscal 2024',
    )
  })

  it('discards the path component -- it is the zip-slip guard on display', () => {
    expect(ArchiveEntries.defaultTitle('../etc/passwd')).toBe('passwd')
  })

  it('a file without extension keeps the whole name', () => {
    expect(ArchiveEntries.defaultTitle('LEIAME')).toBe('LEIAME')
    expect(ArchiveEntries.defaultTitle('.env')).toBe('.env')
  })
})

describe('TitleFields.pick', () => {
  const configured = field({ _id: 'a', slug: 'assunto' })
  const slugSource = field({ _id: 'b', slug: 'codigo' })
  const firstText = field({ _id: 'c', slug: 'nome' })
  const notText = field({ _id: 'd', slug: 'anexo', type: FIELD_TYPE.FILE })

  it('o titulo configurado vence tudo', () => {
    const picked = TitleFields.pick({
      layoutFieldsTitle: 'a',
      rowSlugFieldId: 'b',
      fields: [firstText, slugSource, configured],
    })

    expect(picked?.slug).toBe('assunto')
  })

  it('without a configured title, the slug field takes over', () => {
    const picked = TitleFields.pick({
      layoutFieldsTitle: null,
      rowSlugFieldId: 'b',
      fields: [firstText, slugSource],
    })

    expect(picked?.slug).toBe('codigo')
  })

  it('without either, the first non-native short text', () => {
    const picked = TitleFields.pick({
      fields: [
        notText,
        field({ _id: 'n', slug: 'criado', native: true }),
        firstText,
      ],
    })

    expect(picked?.slug).toBe('nome')
  })

  it('without short text, any non-native', () => {
    const picked = TitleFields.pick({ fields: [notText] })

    expect(picked?.slug).toBe('anexo')
  })

  it('a dangling id falls to the next step, and does not break', () => {
    // Nothing clears `layoutFields.title` when the pointed field is deleted: whoever
    // subscribes to `field.removed` cleans their own config (cascade-dropdown,
    // conditional-fields), and nobody touches the table layout.
    const picked = TitleFields.pick({
      layoutFieldsTitle: 'campo-que-foi-apagado',
      fields: [firstText],
    })

    expect(picked?.slug).toBe('nome')
  })

  it('a field in the trash is not chosen even when configured', () => {
    const picked = TitleFields.pick({
      layoutFieldsTitle: 'a',
      fields: [{ ...configured, trashed: true }, firstText],
    })

    expect(picked?.slug).toBe('nome')
  })

  it('only a native field returns null', () => {
    const picked = TitleFields.pick({
      fields: [field({ _id: 'n', slug: 'criado', native: true })],
    })

    expect(picked).toBeNull()
  })
})

describe('TitleFields.rowSlugField', () => {
  const configuredTitle = field({ _id: 'a', slug: 'assunto' })
  const slugSource = field({ _id: 'b', slug: 'codigo' })
  const firstText = field({ _id: 'c', slug: 'nome' })

  it('order INVERSE to the title: the explicit slug field wins', () => {
    // If the title went first, the next update would rewrite the
    // `sharedRowSlug` of whoever already configured both -- a link that may be
    // circulating out there.
    const picked = TitleFields.rowSlugField({
      layoutFieldsTitle: 'a',
      rowSlugFieldId: 'b',
      fields: [configuredTitle, slugSource],
    })

    expect(picked?.slug).toBe('codigo')
  })

  it('without a slug field, the configured title takes over', () => {
    const picked = TitleFields.rowSlugField({
      layoutFieldsTitle: 'a',
      rowSlugFieldId: null,
      fields: [configuredTitle, firstText],
    })

    expect(picked?.slug).toBe('assunto')
  })

  it('without either there is no slug -- it does not fall to the first text', () => {
    // Not an omission: falling here would make **every** create pay for `listSlugs()`,
    // which is a `distinct` over the whole collection.
    const picked = TitleFields.rowSlugField({ fields: [firstText] })

    expect(picked).toBeNull()
  })
})
