// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { HTTPError } from '#/integrations/tanstack-query/http'
import type { MutationProps } from '#/integrations/tanstack-query/mutations/_shared'
import { screenMessages } from '#/lib/validator-messages'
import { z } from '@lowcodejs/shared'

import { useMutationForm } from './use-mutation-form'

const NameValidator = z.object({ name: z.string() })

type Payload = { readonly name: string }

function wrapper({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function mutationThat(
  mutationFn: (payload: Payload) => Promise<string>,
): (
  options: MutationProps<string, Payload>,
) => ReturnType<typeof useMutation<string, HTTPError, Payload>> {
  return (options) => useMutation({ ...options, mutationFn })
}

describe('useMutationForm', () => {
  it('sends the payload and runs onSuccess with the saved values', async () => {
    const onSuccess = vi.fn()
    const { result } = renderHook(
      () =>
        useMutationForm({
          validator: NameValidator,
          defaults: { name: 'Clientes' },
          fields: ['name'],
          mutation: mutationThat((payload) => Promise.resolve(payload.name)),
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          onSuccess,
        }),
      { wrapper },
    )

    await act(() => result.current.onSubmit())

    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(onSuccess.mock.calls[0]?.[0]).toBe('Clientes')
    expect(onSuccess.mock.calls[0]?.[1]).toEqual({ name: 'Clientes' })
  })

  it('puts the API field error back on the field', async () => {
    const { result } = renderHook(
      () =>
        useMutationForm({
          validator: NameValidator,
          defaults: { name: 'Clientes' },
          fields: ['name'],
          mutation: mutationThat(() =>
            Promise.reject(
              new HTTPError({
                message: 'Invalido',
                status: 422,
                code: 'INVALID',
                errors: { name: 'Nome em uso' },
              }),
            ),
          ),
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          onSuccess: vi.fn(),
        }),
      { wrapper },
    )

    await act(async () => {
      await result.current.onSubmit().catch(() => undefined)
    })

    await waitFor(() =>
      expect(result.current.form.getFieldState('name').error?.message).toBe(
        'Nome em uso',
      ),
    )
  })

  // GRP-01/MENU-01/USR-01: a double click submitted twice. Both calls start
  // before the render that turns `isPending` on (validation is async), so the
  // guard on the rendered value let the second one through.
  it('sends once when submitted twice before the first one settles', async () => {
    const sent = vi.fn(
      (payload: Payload) =>
        new Promise<string>((resolve) => {
          setTimeout(() => resolve(payload.name), 50)
        }),
    )
    const { result } = renderHook(
      () =>
        useMutationForm({
          validator: NameValidator,
          defaults: { name: 'Clientes' },
          fields: ['name'],
          mutation: mutationThat(sent),
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          onSuccess: vi.fn(),
        }),
      { wrapper },
    )

    await act(async () => {
      await Promise.all([result.current.onSubmit(), result.current.onSubmit()])
    })

    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('sends a payload of its own without validating the form', async () => {
    const sent = vi.fn((payload: Payload) => Promise.resolve(payload.name))
    const { result } = renderHook(
      () =>
        useMutationForm({
          validator: NameValidator,
          defaults: { name: '' },
          fields: ['name'],
          mutation: mutationThat(sent),
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          onSuccess: vi.fn(),
        }),
      { wrapper },
    )

    act(() => result.current.send({ name: 'pular' }))

    await waitFor(() => expect(sent).toHaveBeenCalled())
    expect(sent.mock.calls[0]?.[0]).toEqual({ name: 'pular' })
  })

  it('validates with the messages of the screen', async () => {
    const { result } = renderHook(
      () =>
        useMutationForm({
          validator: NameValidator,
          messages: screenMessages({ 'name.required': () => 'Informe o nome' }),
          defaults: {},
          fields: ['name'],
          mutation: mutationThat((payload) => Promise.resolve(payload.name)),
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          onSuccess: vi.fn(),
        }),
      { wrapper },
    )

    await act(() => result.current.onSubmit())

    expect(result.current.form.getFieldState('name').error?.message).toBe(
      'Informe o nome',
    )
  })
})
