import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  userDeactivateSelfException,
  userDeleteSelfException,
  userGroupException,
  userNotFoundException,
  userRestoreException,
  userTrashException,
  userTrashSelfException,
} from './_shared.user-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('user refusals', () => {
  it('translate each fact to the answer the routes always gave', () => {
    expect(userNotFoundException(t)).toMatchObject({
      status: 404,
      code: 'USER_NOT_FOUND',
    })
    expect(
      userGroupException(t, { code: 'USER_GROUP_NOT_INFORMED' }),
    ).toMatchObject({
      status: 400,
      code: 'GROUP_NOT_INFORMED',
      errors: { group: 'Grupo não informado' },
    })
    expect(
      userDeactivateSelfException(t, { code: 'USER_CANNOT_DEACTIVATE_SELF' }),
    ).toMatchObject({ status: 409, code: 'CANNOT_DEACTIVATE_SELF' })
    expect(
      userTrashSelfException(t, { code: 'USER_CANNOT_TRASH_SELF' }),
    ).toMatchObject({ status: 409, code: 'CANNOT_TRASH_SELF' })
    expect(
      userDeleteSelfException(t, { code: 'USER_CANNOT_DELETE_SELF' }),
    ).toMatchObject({ status: 409, code: 'CANNOT_DELETE_SELF' })
    expect(
      userTrashException(t, { code: 'USER_ALREADY_TRASHED' }),
    ).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_ARCHIVED',
    })
    // TASKS 4.26: out of the trash is a 409 of state, not the 404.
    expect(userRestoreException(t, { code: 'USER_NOT_TRASHED' })).toMatchObject(
      {
        status: 409,
        code: 'USER_NOT_ARCHIVED',
      },
    )
  })
})
