import { TABLE_ID_DENIAL } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { RELATIONSHIP_DELETE_REFUSAL } from '#services/relationship-deletion/relationship-deletion.service'

import { relationshipDeleteException } from './_shared.relationship-delete'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('relationshipDeleteException', () => {
  it('answers a restricting link with 409 RELATIONSHIP_DELETE_RESTRICT', () => {
    expect(
      relationshipDeleteException(t, RELATIONSHIP_DELETE_REFUSAL.RESTRICT),
    ).toMatchObject({ status: 409, code: 'RELATIONSHIP_DELETE_RESTRICT' })
  })

  it('answers a denied linked table like the access check does', () => {
    expect(
      relationshipDeleteException(t, {
        denied: TABLE_ID_DENIAL.INSUFFICIENT_PERMISSIONS,
      }),
    ).toMatchObject({ status: 403, code: 'INSUFFICIENT_PERMISSIONS' })
  })

  it('answers a linked table out of scope as a missing table', () => {
    expect(
      relationshipDeleteException(t, {
        denied: TABLE_ID_DENIAL.TABLE_NOT_FOUND,
      }),
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
