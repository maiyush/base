import { fromPartial } from '@total-typescript/shoehorn'
import type { SyntheticEvent } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import type { Merge } from '@lowcodejs/shared'

import {
  applyHTTPErrorToForm,
  guardSubmit,
  setRowFieldErrors,
  swallowHTTPError,
} from './form-errors'
import type { RowValues } from './table'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

type Values = { name: string; permissions: Array<string> }

function fakeForm(): {
  readonly form: UseFormReturn<Values>
  readonly setError: ReturnType<typeof vi.fn>
} {
  const setError = vi.fn()
  return { form: fromPartial<UseFormReturn<Values>>({ setError }), setError }
}

function apiError(status: number, errors?: Record<string, string>): HTTPError {
  return new HTTPError({ message: 'Falhou', status, code: 'X', errors })
}

afterEach(() => {
  vi.mocked(toast.error).mockClear()
})

describe('applyHTTPErrorToForm', () => {
  it('sends a field error to the field, by exact path or by its root', () => {
    const { form, setError } = fakeForm()
    const handled = applyHTTPErrorToForm({
      form,
      error: apiError(422, {
        name: 'Obrigatório',
        'permissions.1': 'Inválida',
      }),
      fields: ['name', 'permissions'],
      context: 'Salvar',
    })

    expect(handled).toBe(true)
    expect(setError).toHaveBeenCalledWith('name', {
      type: 'server',
      message: 'Obrigatório',
    })
    expect(setError).toHaveBeenCalledWith('permissions', {
      type: 'server',
      message: 'Inválida',
    })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('sends an error on an unknown field to root and to the toast', () => {
    const { form, setError } = fakeForm()
    const handled = applyHTTPErrorToForm({
      form,
      error: apiError(422, { other: 'Fora do form' }),
      fields: ['name'],
      context: 'Salvar',
    })

    expect(handled).toBe(true)
    expect(setError).toHaveBeenCalledWith('root', {
      type: 'server',
      message: 'Fora do form',
    })
    expect(toast.error).toHaveBeenCalledWith('Salvar', {
      id: 'Salvar',
      description: 'Fora do form',
    })
  })

  it('turns a 5xx into a retry toast and leaves the form alone', () => {
    const { form, setError } = fakeForm()
    const onRetry = vi.fn()
    const handled = applyHTTPErrorToForm({
      form,
      error: apiError(503),
      fields: ['name'],
      context: 'Salvar',
      toastId: 'save',
      onRetry,
    })

    expect(handled).toBe(false)
    expect(setError).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Salvar', {
      id: 'save',
      description: 'Falhou',
      action: { label: 'Tentar de novo', onClick: onRetry },
    })
  })

  it('offers a retry on a 409 without fields, keeping the root error', () => {
    const { form, setError } = fakeForm()
    const onRetry = vi.fn()
    const handled = applyHTTPErrorToForm({
      form,
      error: apiError(HTTPStatus.CONFLICT),
      fields: ['name'],
      context: 'Salvar',
      onRetry,
    })

    expect(handled).toBe(false)
    expect(setError).toHaveBeenCalledWith('root', {
      type: 'server',
      message: 'Falhou',
    })
    expect(toast.error).toHaveBeenCalledWith('Salvar', {
      id: 'Salvar',
      description: 'Falhou',
      action: { label: 'Tentar de novo', onClick: onRetry },
    })
  })

  it('never offers a retry on 422, 403 or 404', () => {
    for (const status of [422, 403, 404]) {
      const { form } = fakeForm()
      applyHTTPErrorToForm({
        form,
        error: apiError(status),
        fields: ['name'],
        context: 'Salvar',
        onRetry: vi.fn(),
      })

      expect(vi.mocked(toast.error).mock.calls.at(-1)?.[1]).not.toHaveProperty(
        'action',
      )
    }
  })

  it('treats a network failure (status 0) and a non-HTTP error as server errors', () => {
    const { form } = fakeForm()
    applyHTTPErrorToForm({
      form,
      error: apiError(HTTPStatus.NETWORK),
      fields: [],
      context: 'Salvar',
    })
    applyHTTPErrorToForm({
      form,
      error: new TypeError('boom'),
      fields: [],
      context: 'Salvar',
    })

    expect(vi.mocked(toast.error).mock.calls.at(-1)).toEqual([
      'Salvar',
      {
        id: 'Salvar',
        description: 'Não foi possível falar com o servidor.',
        action: undefined,
      },
    ])
  })

  it('sends a 4xx without fields to root', () => {
    const { form, setError } = fakeForm()
    const handled = applyHTTPErrorToForm({
      form,
      error: apiError(403),
      fields: ['name'],
      context: 'Salvar',
    })

    expect(handled).toBe(false)
    expect(setError).toHaveBeenCalledWith('root', {
      type: 'server',
      message: 'Falhou',
    })
  })
})

describe('setRowFieldErrors', () => {
  it('sends each API error to the field with the same slug', () => {
    const setError = vi.fn()
    setRowFieldErrors(fromPartial<UseFormReturn<RowValues>>({ setError }))({
      titulo: 'Obrigatório',
    })
    expect(setError).toHaveBeenCalledWith('titulo', {
      type: 'server',
      message: 'Obrigatório',
    })
  })
})

describe('swallowHTTPError', () => {
  it('swallows an HTTPError the mutation already showed and rethrows the rest', () => {
    expect(() => swallowHTTPError(apiError(422))).not.toThrow()
    expect(() => swallowHTTPError(new TypeError('bug'))).toThrow('bug')
  })
})

describe('guardSubmit', () => {
  function submitEvent(
    form: HTMLFormElement,
  ): Merge<
    SyntheticEvent<HTMLFormElement>,
    { readonly preventDefault: ReturnType<typeof vi.fn> }
  > {
    const preventDefault = vi.fn()
    return Object.assign(
      fromPartial<SyntheticEvent<HTMLFormElement>>({ currentTarget: form }),
      { preventDefault },
    )
  }

  it('lets one submit through per form until the handler settles', async () => {
    const form = fromPartial<HTMLFormElement>({})
    let settle: () => void = () => undefined
    const handler = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve
        }),
    )
    const onSubmit = guardSubmit(handler)

    onSubmit(submitEvent(form))
    const second = submitEvent(form)
    onSubmit(second)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(second.preventDefault).toHaveBeenCalled()

    settle()
    // Let the guard's `finally` run before the next submit.
    await new Promise((resolve) => setTimeout(resolve, 0))
    onSubmit(submitEvent(form))
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('releases the form when the handler throws synchronously', () => {
    const form = fromPartial<HTMLFormElement>({})
    const onSubmit = guardSubmit(() => {
      throw new Error('sync')
    })
    expect(() => onSubmit(submitEvent(form))).toThrow('sync')
    expect(() => onSubmit(submitEvent(form))).toThrow('sync')
  })
})
