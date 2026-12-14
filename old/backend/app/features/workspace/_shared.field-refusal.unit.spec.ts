import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  fieldCategoryAddException,
  fieldCategoryRemoveException,
  fieldCustomOptionException,
  fieldDataException,
  fieldLockedEditException,
  fieldNativeEditException,
  fieldNotFoundException,
  fieldOptionAddException,
  fieldPurgeException,
  fieldRestoreException,
  fieldTrashException,
} from './_shared.field-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('fieldNotFoundException', () => {
  it('answers 404 FIELD_NOT_FOUND, and not 403', () => {
    expect(fieldNotFoundException(t)).toMatchObject({
      status: 404,
      code: 'FIELD_NOT_FOUND',
    })
  })
})

describe('fieldTrashException', () => {
  it.each([
    ['FIELD_NATIVE', 403, 'NATIVE_FIELD_CANNOT_BE_TRASHED'],
    ['FIELD_LOCKED', 403, 'FIELD_LOCKED'],
    ['FIELD_ALREADY_TRASHED', 409, 'FIELD_ALREADY_ARCHIVED'],
  ] as const)('answers %s with %i %s', (fact, status, code) => {
    expect(fieldTrashException(t, { code: fact })).toMatchObject({
      status,
      code,
    })
  })
})

describe('fieldRestoreException', () => {
  it('answers a field out of the trash with 409 NOT_TRASHED', () => {
    expect(
      fieldRestoreException(t, { code: 'FIELD_NOT_TRASHED' }),
    ).toMatchObject({
      status: 409,
      code: 'FIELD_NOT_ARCHIVED',
    })
  })
})

describe('fieldPurgeException', () => {
  it.each([
    ['FIELD_NOT_TRASHED', 409, 'FIELD_NOT_ARCHIVED'],
    ['FIELD_NATIVE', 403, 'NATIVE_FIELD_CANNOT_BE_DELETED'],
    ['FIELD_LOCKED', 403, 'FIELD_LOCKED'],
  ] as const)('answers %s with %i %s', (fact, status, code) => {
    expect(fieldPurgeException(t, { code: fact })).toMatchObject({
      status,
      code,
    })
  })
})

describe('fieldNativeEditException', () => {
  it('answers the trash of a native field with 403', () => {
    expect(fieldNativeEditException(t, { code: 'FIELD_NATIVE' })).toMatchObject(
      {
        status: 403,
        code: 'NATIVE_FIELD_CANNOT_BE_TRASHED',
      },
    )
  })
})

describe('fieldLockedEditException', () => {
  it('answers the edit of a locked field with 403 FIELD_LOCKED', () => {
    expect(fieldLockedEditException(t, { code: 'FIELD_LOCKED' })).toMatchObject(
      {
        status: 403,
        code: 'FIELD_LOCKED',
        message: 'Campo está bloqueado e não pode ser atualizado',
      },
    )
  })
})

describe('fieldCategoryAddException', () => {
  it.each([
    ['FIELD_NOT_CATEGORY', 400, 'INVALID_FIELD_TYPE'],
    ['FIELD_LOCKED', 403, 'FIELD_LOCKED'],
    ['CATEGORY_LABEL_TAKEN', 409, 'CATEGORY_ALREADY_EXISTS'],
    ['CATEGORY_PARENT_NOT_FOUND', 404, 'PARENT_CATEGORY_NOT_FOUND'],
  ] as const)('answers %s with %i %s', (fact, status, code) => {
    expect(fieldCategoryAddException(t, { code: fact })).toMatchObject({
      status,
      code,
    })
  })
})

describe('fieldCategoryRemoveException', () => {
  it.each([
    ['FIELD_NOT_CATEGORY', 400, 'INVALID_FIELD_TYPE'],
    ['CATEGORY_NOT_FOUND', 404, 'CATEGORY_NOT_FOUND'],
  ] as const)('answers %s with %i %s', (fact, status, code) => {
    expect(fieldCategoryRemoveException(t, { code: fact })).toMatchObject({
      status,
      code,
    })
  })
})

describe('fieldCustomOptionException', () => {
  it.each([
    ['FIELD_NOT_DROPDOWN', 400, 'INVALID_FIELD_TYPE'],
    ['FIELD_LOCKED', 403, 'FIELD_LOCKED'],
    ['CUSTOM_OPTIONS_DISABLED', 403, 'CUSTOM_DROPDOWN_OPTIONS_DISABLED'],
  ] as const)('answers %s with %i %s', (fact, status, code) => {
    expect(fieldCustomOptionException(t, { code: fact })).toMatchObject({
      status,
      code,
    })
  })
})

describe('fieldOptionAddException', () => {
  it('points the id or the label that is taken', () => {
    expect(
      fieldOptionAddException(t, { code: 'OPTION_ID_TAKEN' }),
    ).toMatchObject({
      status: 409,
      code: 'DROPDOWN_OPTION_ALREADY_EXISTS',
      errors: { id: 'Já existe opção com este id' },
    })
    expect(
      fieldOptionAddException(t, { code: 'OPTION_LABEL_TAKEN' }),
    ).toMatchObject({
      status: 409,
      code: 'DROPDOWN_OPTION_ALREADY_EXISTS',
      errors: { label: 'Opção já existe no dropdown' },
    })
  })
})

describe('fieldDataException', () => {
  it.each([
    ['SECRET_STORED', 'FIELD_PASSWORD_HAS_VALUES'],
    ['UNIQUE_CONFLICT', 'FIELD_UNIQUE_CONFLICT'],
    ['INCOMPATIBLE', 'FIELD_TYPE_CHANGE_INCOMPATIBLE'],
  ] as const)('answers %s with 409 %s on the field', (refusal, code) => {
    const exception = fieldDataException(t, { code: refusal, slug: 'valor' })

    expect(exception).toMatchObject({ status: 409, code })
    expect(exception.errors).toEqual({ valor: exception.message })
  })
})
