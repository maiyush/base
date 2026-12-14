import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

import {
  relationshipEndpointException,
  relationshipEndpointNotFoundException,
  relationshipLinkNotFoundException,
  relationshipNotFoundException,
  relationshipRequiredException,
  relationshipSideMismatchException,
} from './_shared.relationship-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The status and code a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string] {
  return [exception.status, exception.code]
}

describe('relationship refusals', () => {
  it.each([
    [relationshipNotFoundException(t), 404, 'RELATIONSHIP_NOT_FOUND'],
    [
      relationshipEndpointNotFoundException(t),
      404,
      'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    ],
    [
      relationshipEndpointException(t, {
        code: 'RELATIONSHIP_ENDPOINT_MISMATCH',
      }),
      400,
      'RELATIONSHIP_ENDPOINT_MISMATCH',
    ],
    [relationshipSideMismatchException(t), 400, 'RELATIONSHIP_SIDE_MISMATCH'],
    [relationshipRequiredException(t), 400, 'RELATIONSHIP_REQUIRED'],
    [relationshipLinkNotFoundException(t), 404, 'RELATIONSHIP_LINK_NOT_FOUND'],
  ])('answers %#: %i %s', (exception, status, code) => {
    expect(answer(exception)).toEqual([status, code])
  })
})
