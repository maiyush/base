import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

import {
  metadataFieldAddException,
  metadataFieldEditException,
  metadataFieldRemoveException,
  metadataGroupNotFoundException,
  metadataGroupSlugTakenException,
} from './_shared.user-metadata-group-refusal'

// The sentence in the base language: the spec checks the `code`.
const t = new I18nService().translator('pt-BR')

/** The status and code a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string] {
  return [exception.status, exception.code]
}

describe('user metadata group refusals', () => {
  it('a missing group answers 404', () => {
    expect(answer(metadataGroupNotFoundException(t))).toEqual([
      404,
      'USER_METADATA_GROUP_NOT_FOUND',
    ])
  })

  it('a taken slug answers 409', () => {
    expect(answer(metadataGroupSlugTakenException(t))).toEqual([
      409,
      'USER_METADATA_GROUP_ALREADY_EXISTS',
    ])
  })

  it.each([
    ['USER_METADATA_FIELD_TYPE_NOT_ALLOWED', 400, 'INVALID_PARAMETERS'],
    [
      'USER_METADATA_FIELD_SLUG_TAKEN',
      409,
      'USER_METADATA_FIELD_ALREADY_EXISTS',
    ],
    ['USER_METADATA_FIELD_OPTIONS_INVALID', 400, 'INVALID_PARAMETERS'],
    ['USER_METADATA_FIELD_RULE_NOT_ALLOWED', 422, 'INVALID_FIELD_VALIDATION'],
  ] as const)('add: %s answers %i %s', (code, status, cause) => {
    expect(answer(metadataFieldAddException(t, { code }))).toEqual([
      status,
      cause,
    ])
  })

  it.each([
    ['USER_METADATA_FIELD_NOT_FOUND', 404, 'USER_METADATA_FIELD_NOT_FOUND'],
    ['USER_METADATA_FIELD_OPTIONS_INVALID', 400, 'INVALID_PARAMETERS'],
    ['USER_METADATA_FIELD_RULE_NOT_ALLOWED', 422, 'INVALID_FIELD_VALIDATION'],
  ] as const)('edit: %s answers %i %s', (code, status, cause) => {
    expect(answer(metadataFieldEditException(t, { code }))).toEqual([
      status,
      cause,
    ])
  })

  it('remove: a missing field answers 404', () => {
    expect(
      answer(
        metadataFieldRemoveException(t, {
          code: 'USER_METADATA_FIELD_NOT_FOUND',
        }),
      ),
    ).toEqual([404, 'USER_METADATA_FIELD_NOT_FOUND'])
  })
})
