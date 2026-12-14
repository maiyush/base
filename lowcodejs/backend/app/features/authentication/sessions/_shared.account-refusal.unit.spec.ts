import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import { accountSessionException } from './_shared.account-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('account refusals', () => {
  it('a disabled account answers 401 USER_INACTIVE', () => {
    expect(accountSessionException(t, { code: 'USER_INACTIVE' })).toMatchObject(
      {
        status: 401,
        code: 'USER_INACTIVE',
        message: 'Usuário inativo',
      },
    )
  })
})
