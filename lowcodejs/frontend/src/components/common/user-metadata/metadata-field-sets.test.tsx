// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'

import { detached } from '#/lib/detached'
import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import type { RowValues } from '#/lib/table'
import {
  metadataDefaults,
  metadataPayload,
  withMetadataValidation,
} from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
} from '@lowcodejs/shared'

import { MetadataFieldSets } from './metadata-field-sets'

function field(
  slug: string,
  overrides: Partial<AdministratorUserMetadataFieldShowResponse> = {},
): AdministratorUserMetadataFieldShowResponse {
  return {
    slug,
    name: slug.toUpperCase(),
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    dropdown: [],
    category: [],
    widthInForm: 50,
    permissions: { selfEdit: false, visibleInList: false },
    ...overrides,
  }
}

const GROUP: AdministratorUserMetadataGroupShowResponse = {
  _id: 'g1',
  slug: 'dados',
  name: 'Dados funcionais',
  description: null,
  order: 0,
  active: true,
  fields: [
    field('cpf', { format: FIELD_FORMAT.CPF, required: true }),
    field('telefone', {
      format: FIELD_FORMAT.PHONE,
      permissions: { selfEdit: true, visibleInList: false },
    }),
  ],
  trashed: false,
  trashedAt: null,
  createdAt: '2026-10-26T00:00:00.000Z',
  updatedAt: null,
}

type Values = { name: string; metadata?: Record<string, RowValues> }

function Harness({
  groups,
  selfEditOnly,
  onSubmit,
}: {
  readonly groups: Array<AdministratorUserMetadataGroupShowResponse>
  readonly selfEditOnly: boolean
  readonly onSubmit: (metadata: ReturnType<typeof metadataPayload>) => void
}): React.JSX.Element {
  const form = useForm<Values>({
    defaultValues: {
      name: 'Ana',
      metadata: metadataDefaults(groups, undefined),
    },
    mode: 'onTouched',
    resolver: withMetadataValidation(
      (values) => Promise.resolve({ values, errors: {} }),
      groups,
      selfEditOnly,
      (values) => values.metadata,
    ),
  })

  return (
    <FormProvider {...form}>
      <form
        onSubmit={detached(
          form.handleSubmit((values) => {
            onSubmit(metadataPayload(values.metadata, groups, selfEditOnly))
          }),
        )}
      >
        <MetadataFieldSets
          groups={groups}
          selfEditOnly={selfEditOnly}
        />
        <button type="submit">{m.common_save()}</button>
      </form>
    </FormProvider>
  )
}

describe('MetadataFieldSets', () => {
  it('draws one fieldset per group, with the legend and the fields', () => {
    render(
      <Harness
        groups={[GROUP]}
        selfEditOnly={false}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByText('Dados funcionais')).toBeTruthy()
    expect(screen.getByText('CPF')).toBeTruthy()
    expect(screen.getByText('TELEFONE')).toBeTruthy()
  })

  it('blocks the submit and names the invalid field', async () => {
    const onSubmit = vi.fn()
    render(
      <Harness
        groups={[GROUP]}
        selfEditOnly={false}
        onSubmit={onSubmit}
      />,
    )

    fireEvent.click(screen.getByText(m.common_save()))

    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does not draw a group that is turned off', () => {
    render(
      <Harness
        groups={[{ ...GROUP, active: false }]}
        selfEditOnly={false}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.queryByText('Dados funcionais')).toBeNull()
  })

  it('locks the fields the owner cannot edit', () => {
    render(
      <Harness
        groups={[GROUP]}
        selfEditOnly
        onSubmit={vi.fn()}
      />,
    )

    const inputs = screen.getAllByRole('textbox')
    expect(
      inputs.filter((input) => input.hasAttribute('disabled')),
    ).toHaveLength(1)
  })
})
