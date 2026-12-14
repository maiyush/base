import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  userGroupChangeException,
  userGroupCreateException,
  userGroupEditException,
  userGroupRemoveException,
  userGroupUnheldGrantException,
} from './_shared.user-group-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('user group refusals', () => {
  it('translates every create fact', () => {
    expect(
      userGroupCreateException(t, { code: 'USER_GROUP_SLUG_RESERVED' }),
    ).toMatchObject({ status: 403, code: 'SYSTEM_GROUP_PROTECTED' })
    expect(
      userGroupCreateException(t, { code: 'USER_GROUP_SLUG_TAKEN' }),
    ).toMatchObject({ status: 409, code: 'GROUP_EXISTS' })
    expect(
      userGroupCreateException(t, { code: 'USER_GROUP_PERMISSIONS_REQUIRED' }),
    ).toMatchObject({ status: 422, code: 'INVALID_PARAMETERS' })
    expect(
      userGroupCreateException(t, {
        code: 'USER_GROUP_REFERENCE_NOT_FOUND',
        field: 'encompasses',
      }),
    ).toMatchObject({
      status: 400,
      code: 'USER_GROUP_REFERENCE_NOT_FOUND',
      errors: { encompasses: 'Permissão ou grupo inexistente' },
    })
    expect(
      userGroupCreateException(t, {
        code: 'USER_GROUP_ENCOMPASSES_SYSTEM',
        role: ROLE.REGISTERED,
      }),
    ).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Um grupo não pode englobar o grupo de sistema "Registrado"',
    })
  })

  it('translates every change fact', () => {
    expect(
      userGroupChangeException(t, { code: 'USER_GROUP_SELF_REFERENCE' }),
    ).toMatchObject({ status: 400, code: 'GROUP_SELF_REFERENCE' })
    expect(
      userGroupChangeException(t, { code: 'USER_GROUP_CYCLE' }),
    ).toMatchObject({ status: 400, code: 'GROUP_CYCLE_DETECTED' })
    expect(
      userGroupChangeException(t, { code: 'USER_GROUP_PERMISSIONS_REQUIRED' }),
    ).toMatchObject({ status: 422, code: 'INVALID_PARAMETERS' })
  })

  it('words the system group protection by the question', () => {
    expect(
      userGroupEditException(t, { code: 'USER_GROUP_SYSTEM_PROTECTED' })
        .message,
    ).toBe('Grupos do sistema não podem ser editados')
    expect(
      userGroupRemoveException(t, { code: 'USER_GROUP_SYSTEM_PROTECTED' })
        .message,
    ).toBe('Grupos do sistema não podem ser excluídos')
    expect(
      userGroupRemoveException(t, { code: 'USER_GROUP_HAS_MEMBERS' }),
    ).toMatchObject({ status: 409, code: 'GROUP_HAS_USERS' })
  })

  it('refuses an unheld grant with 403', () => {
    expect(userGroupUnheldGrantException(t)).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
  })
})
