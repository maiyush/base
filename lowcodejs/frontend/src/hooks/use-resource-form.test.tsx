// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import * as React from 'react'
import type { Mock } from 'vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import type { MutationProps } from '#/integrations/tanstack-query/mutations/_shared'
import { z } from '@lowcodejs/shared'

import type { ResourceForm } from './use-resource-form'
import { useResourceForm } from './use-resource-form'

const navigate = vi.hoisted(() => vi.fn())
const toastSuccess = vi.hoisted(() => vi.fn())

vi.mock(
  '@tanstack/react-router',
  async (importOriginal): Promise<Record<string, unknown>> => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useNavigate: (): typeof navigate => navigate,
  }),
)
vi.mock('sonner', async (importOriginal): Promise<object> => {
  const original = await importOriginal<{ toast: object }>()
  return { ...original, toast: { ...original.toast, success: toastSuccess } }
})

const NameValidator = z.object({ name: z.string() })

type Payload = { readonly name: string }

const client = new QueryClient({
  defaultOptions: { mutations: { retry: false } },
})

function wrapper({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function useSaving(
  options: MutationProps<string, Payload>,
): ReturnType<typeof useMutation<string, HTTPError, Payload>> {
  return useMutation({
    ...options,
    mutationFn: (payload: Payload) => Promise.resolve(payload.name),
  })
}

/**
 * The create/edit form of a resource wires invalidation, toast and the way back
 * (`frontend.md` §11.1: the typecheck does not see a dropped call).
 */
describe('useResourceForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function render(backTo?: { readonly to: '/users' }): {
    readonly result: { readonly current: ResourceForm<{ name: string }> }
    readonly onSaved: Mock
  } {
    const onSaved = vi.fn()
    const { result } = renderHook(
      () =>
        useResourceForm({
          formId: 'user-form',
          validator: NameValidator,
          defaults: { name: 'Ana' },
          fields: ['name'],
          mutation: useSaving,
          error: 'Erro ao salvar',
          payload: (values) => ({ name: values.name }),
          invalidate: [['users'], ['users', 'paginated']],
          success: { title: 'Salvo', description: 'Usuário atualizado' },
          onSaved,
          backTo,
        }),
      { wrapper },
    )
    return { result, onSaved }
  }

  it('invalidates every family, toasts, calls onSaved and goes back after saving', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result, onSaved } = render({ to: '/users' })

    await act(() => result.current.onSubmit())

    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith('Ana', { name: 'Ana' }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['users'] })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['users', 'paginated'],
    })
    expect(toastSuccess).toHaveBeenCalledWith('Salvo', {
      description: 'Usuário atualizado',
    })
    expect(navigate).toHaveBeenCalledWith({ replace: true, to: '/users' })
    invalidate.mockRestore()
  })

  it('stays on the screen after saving when there is no backTo', async () => {
    const { result, onSaved } = render()

    await act(() => result.current.onSubmit())

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(navigate).not.toHaveBeenCalled()
  })

  it('discard resets the form and goes back', () => {
    const { result } = render({ to: '/users' })
    act(() =>
      result.current.form.setValue('name', 'Bia', { shouldDirty: true }),
    )

    act(() => result.current.discard())

    expect(result.current.form.getValues('name')).toBe('Ana')
    expect(navigate).toHaveBeenCalledWith({ replace: true, to: '/users' })
  })

  it('exposes the form id it was given', () => {
    expect(render().result.current.formId).toBe('user-form')
  })
})
