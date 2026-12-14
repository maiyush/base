import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  storageCompleteException,
  storageDeclaredSizeException,
  storageExtensionException,
  storageReportedSizeException,
} from './_shared.file-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('file refusals', () => {
  it('an upload no longer open answers as the missing one', () => {
    const exception = storageCompleteException(t, {
      code: 'STORAGE_UPLOAD_NOT_PENDING',
    })

    expect([exception.status, exception.code]).toEqual([
      404,
      'FILE_UPLOAD_NOT_FOUND',
    ])
    expect(exception.message).toBe('Upload não encontrado')
  })

  it('the cap answers 422 on the declared size and 413 on the reported one', () => {
    const error = {
      code: 'STORAGE_TOO_LARGE',
      maxSize: 5 * 1024 * 1024,
    } as const

    const declared = storageDeclaredSizeException(t, error)
    const reported = storageReportedSizeException(t, error)

    expect([declared.status, declared.code]).toEqual([422, 'FILE_TOO_LARGE'])
    expect([reported.status, reported.code]).toEqual([413, 'FILE_TOO_LARGE'])
    expect(declared.message).toContain('5')
  })

  it('the extension off the list answers 422 naming it', () => {
    const exception = storageExtensionException(t, {
      code: 'STORAGE_EXTENSION_NOT_ALLOWED',
      extension: 'svg',
      accepted: ['png', 'pdf'],
    })

    expect([exception.status, exception.code]).toEqual([
      422,
      'FILE_EXTENSION_NOT_ALLOWED',
    ])
    expect(exception.message).toContain('svg')
  })
})
