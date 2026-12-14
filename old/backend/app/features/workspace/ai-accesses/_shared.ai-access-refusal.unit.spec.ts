import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

import {
  aiAccessIssueException,
  aiAccessNotFoundException,
  aiAccessRevokeException,
} from './_shared.ai-access-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The status and code a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string] {
  return [exception.status, exception.code]
}

describe('ai-access refusals', () => {
  it('a trashed board answers 404 TABLE_NOT_FOUND', () => {
    expect(
      answer(aiAccessIssueException(t, { code: 'AI_ACCESS_TABLE_TRASHED' })),
    ).toEqual([404, 'TABLE_NOT_FOUND'])
  })

  it('a table that is not a Kanban answers 422', () => {
    expect(
      answer(aiAccessIssueException(t, { code: 'AI_ACCESS_TABLE_NOT_KANBAN' })),
    ).toEqual([422, 'AI_ACCESS_TABLE_NOT_KANBAN'])
  })

  it('a missing credential answers 404 RESOURCE_NOT_FOUND', () => {
    expect(answer(aiAccessNotFoundException(t))).toEqual([
      404,
      'RESOURCE_NOT_FOUND',
    ])
  })

  it('an already revoked credential answers as the missing one', () => {
    expect(
      answer(aiAccessRevokeException(t, { code: 'AI_ACCESS_ALREADY_REVOKED' })),
    ).toEqual(answer(aiAccessNotFoundException(t)))
  })
})
