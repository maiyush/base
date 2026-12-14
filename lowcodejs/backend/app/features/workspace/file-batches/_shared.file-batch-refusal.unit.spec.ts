import { ROW_FILE_BATCH_MAX_FILES } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  archiveOpenException,
  fileBatchArchiveException,
  fileBatchEntryException,
  fileBatchFieldException,
  fileBatchFillException,
} from './_shared.file-batch-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('file-batch refusals', () => {
  it('the archive answers 400, or 413 over the cap', () => {
    const answers = (
      [
        'ARCHIVE_EXTENSION_INVALID',
        'ARCHIVE_EMPTY_FILE',
        'ARCHIVE_TOO_LARGE',
      ] as const
    ).map((code) => {
      const exception = fileBatchArchiveException(t, { code })
      return [exception.status, exception.code]
    })

    expect(answers).toEqual([
      [400, 'ARCHIVE_EXTENSION_INVALID'],
      [400, 'ARCHIVE_EMPTY_FILE'],
      [413, 'ARCHIVE_TOO_LARGE'],
    ])
  })

  it('a field the batch cannot fill answers 422 with the same code', () => {
    const exception = fileBatchFieldException(t, {
      code: 'ROW_FILE_BATCH_FILE_FIELD_INVALID',
    })

    expect([exception.status, exception.code]).toEqual([
      422,
      'ROW_FILE_BATCH_FILE_FIELD_INVALID',
    ])
  })

  it('the required fields are named in the message', () => {
    const exception = fileBatchFillException(t, {
      code: 'ROW_FILE_BATCH_REQUIRED_FIELDS',
      names: ['CPF', 'Nome'],
    })

    expect([exception.status, exception.code]).toEqual([
      422,
      'ROW_FILE_BATCH_REQUIRED_FIELDS',
    ])
    expect(exception.message).toContain('CPF, Nome')
  })

  it('the entry is named in the message', () => {
    const exception = fileBatchEntryException(t, {
      code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN',
      name: 'a.pdf',
    })

    expect([exception.status, exception.code]).toEqual([
      422,
      'ROW_FILE_BATCH_ENTRY_UNKNOWN',
    ])
    expect(exception.message).toContain('a.pdf')
  })
})

describe('archiveOpenException', () => {
  it('answers an empty archive with 400 ARCHIVE_EMPTY', () => {
    expect(archiveOpenException(t, { code: 'ARCHIVE_EMPTY' })).toMatchObject({
      status: 400,
      code: 'ARCHIVE_EMPTY',
    })
  })

  it('names the count and the limit when the archive has too many files', () => {
    const exception = archiveOpenException(t, {
      code: 'ARCHIVE_TOO_MANY_FILES',
      count: ROW_FILE_BATCH_MAX_FILES + 1,
    })

    expect(exception).toMatchObject({
      status: 400,
      code: 'ARCHIVE_TOO_MANY_FILES',
    })
    expect(exception.message).toContain(String(ROW_FILE_BATCH_MAX_FILES + 1))
    expect(exception.message).toContain(String(ROW_FILE_BATCH_MAX_FILES))
  })

  it('answers an unreadable archive with 400 ARCHIVE_INVALID', () => {
    expect(archiveOpenException(t, { code: 'ARCHIVE_INVALID' })).toMatchObject({
      status: 400,
      code: 'ARCHIVE_INVALID',
    })
  })
})
