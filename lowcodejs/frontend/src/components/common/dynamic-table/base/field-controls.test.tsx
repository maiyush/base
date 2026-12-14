// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { describe, expect, it } from 'vitest'

import { AppField } from '#/integrations/react-hook-form/app-field'

import { FieldChoiceSwitch } from './field-choice-switch'
import { FieldColor } from './field-color'
import { FieldNumber } from './field-number'
import { FieldSecret } from './field-secret'
import { FieldText } from './field-text'
import { FieldTextarea } from './field-textarea'

type Values = {
  driver: string
  port: number | null
  size: string
  token: string | null
  host: string | null
  notes: string | null
  color: string
}

const DEFAULTS: Values = {
  driver: 'local',
  port: 587,
  size: '10',
  token: null,
  host: null,
  notes: null,
  color: '#a3a3a3',
}

let current: UseFormReturn<Values> | null = null

function Form(): React.JSX.Element {
  const form = useForm<Values>({ defaultValues: DEFAULTS })
  // The test reads the form after the render commits, not during it.
  useEffect(() => {
    current = form
  })
  return (
    <>
      <AppField
        name="driver"
        control={form.control}
      >
        <FieldChoiceSwitch
          label="Habilitar S3"
          on="s3"
          off="local"
          testId="driver-switch"
        />
      </AppField>
      <AppField
        name="port"
        control={form.control}
      >
        <FieldNumber
          label="Porta"
          testId="port-input"
        />
      </AppField>
      <AppField
        name="size"
        control={form.control}
      >
        <FieldNumber
          label="Tamanho"
          valueType="text"
          testId="size-input"
        />
      </AppField>
      <AppField
        name="token"
        control={form.control}
      >
        <FieldSecret
          label="Token"
          toggleLabel={() => 'Mostrar/ocultar token'}
          testId="token-input"
        />
      </AppField>
      <AppField
        name="host"
        control={form.control}
      >
        <FieldText
          label="Host"
          testId="host-input"
        />
      </AppField>
      <AppField
        name="notes"
        control={form.control}
      >
        <FieldTextarea
          label="Notas"
          testId="notes-input"
        />
      </AppField>
      <AppField
        name="color"
        control={form.control}
      >
        <FieldColor label="Cor" />
      </AppField>
    </>
  )
}

describe('form field controls', () => {
  it('keeps the on/off choice as the two text values', () => {
    render(<Form />)
    fireEvent.click(screen.getByRole('switch'))
    expect(current?.getValues('driver')).toBe('s3')
  })

  it('reads a number field and a text-kept number field', () => {
    render(<Form />)
    expect(screen.getByLabelText('Porta')).toHaveProperty('value', '587')
    expect(screen.getByLabelText('Tamanho')).toHaveProperty('value', '10')
  })

  it('draws a null secret and a null text as empty inputs', () => {
    const { container } = render(<Form />)
    const token = container.querySelector('[data-testid="token-input"]')
    const host = container.querySelector('[data-testid="host-input"]')
    expect(token).toHaveProperty('value', '')
    expect(host).toHaveProperty('value', '')
  })

  it('puts an explicit test id only on the input', () => {
    const { container } = render(<Form />)
    expect(
      container.querySelectorAll('[data-testid="host-input"]'),
    ).toHaveLength(1)
  })

  it('draws a null textarea as empty and shows the picked color', () => {
    const { container } = render(<Form />)
    const notes = container.querySelector('[data-testid="notes-input"]')
    expect(notes).toHaveProperty('value', '')
    expect(screen.getByText('#a3a3a3')).toBeTruthy()
  })
})
