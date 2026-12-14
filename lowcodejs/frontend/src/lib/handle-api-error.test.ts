import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { HTTPError } from '#/integrations/tanstack-query/http'

import { apiErrorMessage, handleApiError } from './handle-api-error'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

function apiError(
  code: string,
  errors?: Record<string, string>,
  status = 400,
): HTTPError {
  return new HTTPError({ message: 'Da API', status, code, errors })
}

afterEach(() => {
  vi.mocked(toast.error).mockClear()
})

describe('handleApiError', () => {
  it('a non-HTTP error is an unexpected error toast', () => {
    handleApiError(new TypeError('x'), { context: 'Salvar' })
    expect(toast.error).toHaveBeenCalledWith('Salvar', {
      description: 'Erro inesperado',
    })
  })

  it('field errors go to onFieldErrors and skip the toast', () => {
    const onFieldErrors = vi.fn()
    handleApiError(apiError('VALIDATION_ERROR', { nome: 'Obrigatório' }), {
      context: 'Salvar',
      onFieldErrors,
    })
    expect(onFieldErrors).toHaveBeenCalledWith({ nome: 'Obrigatório' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('a code handler wins over the toast, and codes swap the description', () => {
    const handler = vi.fn()
    const conflict = apiError('CONFLICT')
    handleApiError(conflict, {
      context: 'Salvar',
      codeHandlers: { CONFLICT: handler },
    })
    expect(handler).toHaveBeenCalledWith(conflict)

    handleApiError(apiError('CONFLICT'), {
      context: 'Salvar',
      codes: { CONFLICT: 'Já existe' },
    })
    expect(toast.error).toHaveBeenCalledWith('Salvar', {
      description: 'Já existe',
    })
  })

  it('a known code gets its own title; the rest uses the context', () => {
    handleApiError(apiError('ACCESS_DENIED'), { context: 'Salvar' })
    handleApiError(apiError('OTHER'), { context: 'Salvar' })
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      ['Acesso negado', { description: 'Da API' }],
      ['Salvar', { description: 'Da API' }],
    ])
  })
})

describe('apiErrorMessage', () => {
  it('reads the API message or falls back', () => {
    expect(apiErrorMessage(apiError('X'), 'padrão')).toBe('Da API')
    expect(apiErrorMessage(new Error('bug'), 'padrão')).toBe('padrão')
  })
})
