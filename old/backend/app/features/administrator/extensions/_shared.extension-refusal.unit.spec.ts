import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'

import {
  extensionBulkSettingsException,
  extensionScopeException,
  extensionSwitchException,
  extensionTableScopeException,
} from './_shared.extension-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The status, code and message a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string, string] {
  return [exception.status, exception.code, exception.message]
}

describe('extension refusals', () => {
  it('turning on an unavailable extension answers 400', () => {
    expect(
      answer(extensionSwitchException(t, { code: 'EXTENSION_UNAVAILABLE' })),
    ).toEqual([
      400,
      'EXTENSION_UNAVAILABLE',
      'Extensão indisponível: o manifesto não foi encontrado no boot atual',
    ])
  })

  it('turning off a bound plugin answers 409', () => {
    expect(
      answer(
        extensionSwitchException(t, { code: 'EXTENSION_HAS_TABLE_BINDING' }),
      ),
    ).toEqual([
      409,
      'EXTENSION_HAS_TABLE_BINDING',
      'Extensão vinculada a tabelas: desvincule o escopo antes de desativar',
    ])
  })

  it('a scope on what is not a plugin answers 400', () => {
    expect(
      answer(
        extensionTableScopeException(t, { code: 'EXTENSION_NOT_A_PLUGIN' }),
      ),
    ).toEqual([
      400,
      'TABLE_SCOPE_NOT_APPLICABLE',
      'Escopo por tabela só se aplica a plugins',
    ])
  })

  it('all on a guard that cannot enforce it answers 400 with the field', () => {
    const exception = extensionScopeException(t, {
      code: 'TABLE_SCOPE_ALL_NOT_SUPPORTED',
    })

    expect(answer(exception)).toEqual([
      400,
      'TABLE_SCOPE_ALL_NOT_SUPPORTED',
      'Este plugin precisa ser vinculado a tabelas específicas',
    ])
    expect(exception.errors).toEqual({
      tableScope: 'Escolha as tabelas uma a uma',
    })
  })

  it.each([
    [
      'EXTENSION_NOT_A_PLUGIN',
      'Configuração de tabelas só se aplica a plugins',
    ],
    [
      'EXTENSION_NOT_A_ROW_GUARD',
      'Configuração em lote só é suportada por plugins row-access-guard',
    ],
  ] as const)('bulk settings on %s answers 400', (code, message) => {
    expect(answer(extensionBulkSettingsException(t, { code }))).toEqual([
      400,
      'TABLE_SCOPE_NOT_APPLICABLE',
      message,
    ])
  })
})
