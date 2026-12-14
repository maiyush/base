import {
  FIELD_TYPE,
  ROW_FILE_BATCH_MAX_BYTES,
  ROW_FILE_BATCH_STATUS,
} from '@lowcodejs/shared'
import type { RowFileBatchEntry } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import { RowFileBatch } from './row-file-batch.entity'

function entry(name: string): RowFileBatchEntry {
  return { path: name, storage: null, name, title: name }
}

describe('RowFileBatch.create', () => {
  it('is born PENDING, without a job, with nothing processed out of its entries', () => {
    const batch = RowFileBatch.create({
      id: 'batch-1',
      table: 'table-1',
      owner: 'user-1',
      archiveStorage: 'zip-1',
      entries: [entry('a.pdf'), entry('b.pdf')],
    })

    expect(batch.snapshot()).toEqual({
      id: 'batch-1',
      table: 'table-1',
      owner: 'user-1',
      archiveStorage: 'zip-1',
      entries: [entry('a.pdf'), entry('b.pdf')],
      titleFieldId: null,
      fileFieldId: null,
      categoryFieldId: null,
      categoryIds: [],
      status: ROW_FILE_BATCH_STATUS.PENDING,
      jobId: null,
      idempotencyKey: null,
      counters: { processed: 0, total: 2, errors: 0 },
    })
  })

  it('on the loose-files path it has no archive and already knows its fields', () => {
    const state = RowFileBatch.create({
      id: 'batch-1',
      table: 'table-1',
      owner: 'user-1',
      entries: [entry('a.pdf')],
      titleFieldId: 'title',
      fileFieldId: 'file',
    }).snapshot()

    expect(state).toMatchObject({
      archiveStorage: null,
      titleFieldId: 'title',
      fileFieldId: 'file',
    })
  })
})

describe('RowFileBatch.plan', () => {
  it('replaces entries and fields and starts the progress over', () => {
    const batch = RowFileBatch.restore({
      id: 'batch-1',
      table: 'table-1',
      owner: 'user-1',
      archiveStorage: 'zip-1',
      entries: [entry('a.pdf'), entry('b.pdf'), entry('c.pdf')],
      titleFieldId: null,
      fileFieldId: null,
      categoryFieldId: null,
      categoryIds: [],
      status: ROW_FILE_BATCH_STATUS.PENDING,
      jobId: null,
      idempotencyKey: null,
      counters: { processed: 2, total: 3, errors: 1 },
    })

    batch.plan({
      entries: [entry('a.pdf')],
      titleFieldId: 'title',
      fileFieldId: 'file',
    })

    expect(batch.snapshot()).toMatchObject({
      entries: [entry('a.pdf')],
      titleFieldId: 'title',
      fileFieldId: 'file',
      counters: { processed: 0, total: 1, errors: 0 },
    })
  })
})

describe('RowFileBatch folder', () => {
  const folders = FieldFactory.makeField({
    _id: 'folders',
    slug: 'pastas',
    type: FIELD_TYPE.CATEGORY,
    category: [
      {
        id: 'artigos',
        label: 'Artigos',
        children: [{ id: 'web', label: 'Web', children: [] }],
      },
    ],
  })
  const title = FieldFactory.makeTextShortField({ _id: 'title', slug: 'nome' })

  it('without a folder field the batch has no folder', () => {
    expect(RowFileBatch.pickFolder([folders], {}).value).toEqual({
      categoryFieldId: null,
      categoryIds: [],
    })
  })

  it('takes the CATEGORY field and its nodes, and refuses another type', () => {
    expect(
      RowFileBatch.pickFolder([folders, title], {
        categoryFieldId: 'folders',
        categoryIds: ['web'],
      }).value,
    ).toEqual({ categoryFieldId: 'folders', categoryIds: ['web'] })
    expect(
      RowFileBatch.pickFolder([folders, title], {
        categoryFieldId: 'title',
        categoryIds: ['web'],
      }).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_CATEGORY_FIELD_INVALID' })
  })
})

describe('RowFileBatch.PROGRESS_STATUSES', () => {
  it('takes progress only before the run ends', () => {
    expect(RowFileBatch.PROGRESS_STATUSES).toEqual([
      ROW_FILE_BATCH_STATUS.PENDING,
      ROW_FILE_BATCH_STATUS.RUNNING,
    ])
  })
})

describe('RowFileBatch.acceptArchive', () => {
  it('takes a non-empty .zip within the cap, whatever the case of the extension', () => {
    expect(
      RowFileBatch.acceptArchive({ filename: 'Docs.ZIP', size: 10 }).isRight(),
    ).toBe(true)
  })

  it('refuses another extension before looking at the size', () => {
    expect(
      RowFileBatch.acceptArchive({ filename: 'docs.rar', size: 0 }).value,
    ).toEqual({ code: 'ARCHIVE_EXTENSION_INVALID' })
  })

  it('refuses an empty file', () => {
    expect(
      RowFileBatch.acceptArchive({ filename: 'docs.zip', size: 0 }).value,
    ).toEqual({ code: 'ARCHIVE_EMPTY_FILE' })
  })

  it('refuses a file over the cap', () => {
    expect(
      RowFileBatch.acceptArchive({
        filename: 'docs.zip',
        size: ROW_FILE_BATCH_MAX_BYTES + 1,
      }).value,
    ).toEqual({ code: 'ARCHIVE_TOO_LARGE' })
  })
})

describe('RowFileBatch.pickFields', () => {
  const title = FieldFactory.makeTextShortField({
    _id: 'title',
    slug: 'titulo',
  })
  const file = FieldFactory.makeFileField({ _id: 'file', slug: 'anexo' })

  it('picks a live text field for the title and a live FILE field', () => {
    const picked = RowFileBatch.pickFields([title, file], {
      titleFieldId: 'title',
      fileFieldId: 'file',
    })

    expect(picked.value).toEqual({ titleField: title, fileField: file })
  })

  it('takes a long text as the title too', () => {
    const long = FieldFactory.makeTextLongField({ _id: 'long' })

    const picked = RowFileBatch.pickFields([long, file], {
      titleFieldId: 'long',
      fileFieldId: 'file',
    })

    expect(picked.isRight()).toBe(true)
  })

  it('refuses a title field that is missing, trashed or not text', () => {
    const trashed = FieldFactory.makeTextShortField({
      _id: 'title',
      trashed: true,
    })

    for (const fields of [[file], [trashed, file]]) {
      const picked = RowFileBatch.pickFields(fields, {
        titleFieldId: 'title',
        fileFieldId: 'file',
      })
      expect(picked.value).toEqual({
        code: 'ROW_FILE_BATCH_TITLE_FIELD_INVALID',
      })
    }
    expect(
      RowFileBatch.pickFields([title, file], {
        titleFieldId: 'file',
        fileFieldId: 'file',
      }).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_TITLE_FIELD_INVALID' })
  })

  it('refuses a file field that is not FILE', () => {
    expect(
      RowFileBatch.pickFields([title, file], {
        titleFieldId: 'title',
        fileFieldId: 'title',
      }).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_FILE_FIELD_INVALID' })
  })
})

describe('RowFileBatch.ensureFillable', () => {
  const title = FieldFactory.makeTextShortField({
    _id: 'title',
    required: true,
  })
  const file = FieldFactory.makeFileField({ _id: 'file', required: true })
  const always = (): boolean => true

  it('passes when only the picked fields are required', () => {
    const filled = RowFileBatch.ensureFillable(
      [title, file],
      { titleField: title, fileField: file },
      always,
    )

    expect(filled.isRight()).toBe(true)
  })

  it('names every other required field the rows would leave empty', () => {
    const cpf = FieldFactory.makeTextShortField({
      _id: 'cpf',
      name: 'CPF',
      required: true,
    })
    const nameValue = FieldFactory.makeTextShortField({
      _id: 'n',
      name: 'Nome',
      required: true,
    })

    const filled = RowFileBatch.ensureFillable(
      [title, file, cpf, nameValue],
      { titleField: title, fileField: file },
      always,
    )

    expect(filled.value).toEqual({
      code: 'ROW_FILE_BATCH_REQUIRED_FIELDS',
      names: ['CPF', 'Nome'],
    })
  })

  it('ignores optional, trashed and native fields, and what the row does not demand on create', () => {
    const optional = FieldFactory.makeTextShortField({ _id: 'o' })
    const trashed = FieldFactory.makeTextShortField({
      _id: 't',
      required: true,
      trashed: true,
    })
    const native = FieldFactory.makeTextShortField({
      _id: 'x',
      required: true,
      native: true,
    })
    const reaction = FieldFactory.makeTextShortField({
      _id: 'r',
      required: true,
    })

    const filled = RowFileBatch.ensureFillable(
      [title, file, optional, trashed, native, reaction],
      { titleField: title, fileField: file },
      (field) => field._id !== 'r',
    )

    expect(filled.isRight()).toBe(true)
  })
})

describe('RowFileBatch.admitEntries', () => {
  const zipped = entry('a.pdf')

  it('keeps a known path with the edited title, and an owned upload', () => {
    const admitted = RowFileBatch.admitEntries(
      [
        { path: 'a.pdf', name: 'a.pdf', title: 'Contrato' },
        { storage: 's1', name: 'b.pdf', title: 'Recibo' },
      ],
      { known: [zipped], owned: new Set(['s1']) },
    )

    expect(admitted.value).toEqual([
      { ...zipped, title: 'Contrato' },
      { path: null, storage: 's1', name: 'b.pdf', title: 'Recibo' },
    ])
  })

  it('refuses a path outside the stored batch', () => {
    const admitted = RowFileBatch.admitEntries(
      [{ path: '../etc/passwd', name: 'x', title: 'x' }],
      { known: [zipped], owned: new Set() },
    )

    expect(admitted.value).toEqual({
      code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN',
      name: 'x',
    })
  })

  it('refuses an upload of someone else, with the same fact as the unknown path', () => {
    const admitted = RowFileBatch.admitEntries(
      [{ storage: 'alien', name: 'y', title: 'y' }],
      { known: [], owned: new Set() },
    )

    expect(admitted.value).toEqual({
      code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN',
      name: 'y',
    })
  })

  it('refuses the same path or upload twice', () => {
    expect(
      RowFileBatch.admitEntries(
        [
          { path: 'a.pdf', name: 'a', title: 'a' },
          { path: 'a.pdf', name: 'a2', title: 'a' },
        ],
        { known: [zipped], owned: new Set() },
      ).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_ENTRY_DUPLICATED', name: 'a2' })
    expect(
      RowFileBatch.admitEntries(
        [
          { storage: 's1', name: 'b', title: 'b' },
          { storage: 's1', name: 'b2', title: 'b' },
        ],
        { known: [], owned: new Set(['s1']) },
      ).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_ENTRY_DUPLICATED', name: 'b2' })
  })

  it('refuses an entry with neither path nor upload', () => {
    expect(
      RowFileBatch.admitEntries([{ name: 'z', title: 'z' }], {
        known: [],
        owned: new Set(),
      }).value,
    ).toEqual({ code: 'ROW_FILE_BATCH_ENTRY_EMPTY', name: 'z' })
  })
})

describe('RowFileBatch getters', () => {
  it('expose the job and the entries', () => {
    const batch = RowFileBatch.restore({
      id: 'batch-1',
      table: 'table-1',
      owner: 'user-1',
      archiveStorage: null,
      entries: [entry('a.pdf')],
      titleFieldId: 'title',
      fileFieldId: 'file',
      categoryFieldId: null,
      categoryIds: [],
      status: ROW_FILE_BATCH_STATUS.RUNNING,
      jobId: 'job-1',
      idempotencyKey: null,
      counters: { processed: 0, total: 1, errors: 0 },
    })

    expect(batch.id).toBe('batch-1')
    expect(batch.jobId).toBe('job-1')
    expect(batch.entries).toEqual([entry('a.pdf')])
  })
})

describe('RowFileBatch.isIdempotencyKey', () => {
  it('quando a chave e um UUID ou token simples, aceita', () => {
    expect(
      RowFileBatch.isIdempotencyKey('c0ffee00-1111-4222-8333-444455556666'),
    ).toBe(true)
    expect(RowFileBatch.isIdempotencyKey('abc_DEF-12')).toBe(true)
  })

  it('quando a chave e curta, longa, tem espaco ou e-mail, recusa', () => {
    expect(RowFileBatch.isIdempotencyKey('curta')).toBe(false)
    expect(RowFileBatch.isIdempotencyKey('a'.repeat(129))).toBe(false)
    expect(RowFileBatch.isIdempotencyKey('a b a b a b')).toBe(false)
    expect(
      RowFileBatch.isIdempotencyKey(
        'ana' + String.fromCharCode(64) + 'example.com',
      ),
    ).toBe(false)
  })
})
