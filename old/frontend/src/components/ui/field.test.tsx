// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it } from 'vitest'

import { SingleDatepicker } from '#/components/common/datepicker'
import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { GroupCombobox, GroupMultiSelect } from '#/components/common/selectors'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'

// FieldLabel's `htmlFor` only names the control when the `id` reaches the
// focusable element: each case mounts label + control and looks the control
// up by its label.

function mount(element: React.ReactElement): void {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false, retry: false } },
  })
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>)
}

function labelled(
  text: string,
  id: string,
  control: React.ReactNode,
): React.ReactElement {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{text}</FieldLabel>
      {control}
    </Field>
  )
}

describe('FieldLabel htmlFor reaches the control', () => {
  it('Datepicker: the id goes to the text input', () => {
    mount(
      labelled(
        'Nascimento',
        'birth',
        <SingleDatepicker
          id="birth"
          value={null}
          onChange={() => {}}
        />,
      ),
    )
    expect(screen.getByLabelText('Nascimento').tagName).toBe('INPUT')
  })

  it('GroupCombobox: the id goes to the combobox input', () => {
    mount(labelled('Grupo', 'group', <GroupCombobox id="group" />))
    expect(screen.getByRole('combobox', { name: 'Grupo' })).toBeTruthy()
  })

  it('GroupMultiSelect: the id goes to the chips input', () => {
    mount(labelled('Grupos', 'groups', <GroupMultiSelect id="groups" />))
    expect(screen.getByLabelText('Grupos').tagName).toBe('INPUT')
  })

  it('SelectTrigger: the id goes to the trigger', () => {
    mount(
      labelled(
        'Formato',
        'format',
        <Select items={[{ label: 'A', value: 'a' }]}>
          <SelectTrigger id="format">
            <SelectValue />
          </SelectTrigger>
          <SelectContent />
        </Select>,
      ),
    )
    expect(screen.getByLabelText('Formato').tagName).toBe('BUTTON')
  })

  it('Switch: the switch is named by the label', () => {
    mount(labelled('Habilitar S3', 'driver', <Switch id="driver" />))
    expect(screen.getByRole('switch', { name: 'Habilitar S3' })).toBeTruthy()
  })

  it('FileUploadWithStorage: the id goes to the choose-file button', () => {
    mount(
      labelled(
        'Anexo',
        'attachment',
        <FileUploadWithStorage
          id="attachment"
          value={[]}
          onValueChange={() => {}}
          onStorageChange={() => {}}
        />,
      ),
    )
    expect(screen.getByLabelText('Anexo').tagName).toBe('BUTTON')
  })
})

describe('Field data-invalid reaches the control as aria-invalid', () => {
  it('Input, Textarea, SelectTrigger and ComboboxInput inherit it from Field', () => {
    mount(
      <Field data-invalid>
        <Input aria-label="texto" />
        <Textarea aria-label="longo" />
        <Select items={[{ label: 'A', value: 'a' }]}>
          <SelectTrigger aria-label="opcao">
            <SelectValue />
          </SelectTrigger>
          <SelectContent />
        </Select>
        <GroupCombobox />
      </Field>,
    )
    const select = screen.getByLabelText('opcao')
    const comboboxes = screen
      .getAllByRole('combobox')
      .filter((element) => element !== select)
    const controls = [
      screen.getByLabelText('texto'),
      screen.getByLabelText('longo'),
      select,
      ...comboboxes,
    ]
    expect(controls).toHaveLength(4)
    for (const control of controls)
      expect(control.getAttribute('aria-invalid')).toBe('true')
  })

  it('outside an invalid Field the control gets no aria-invalid', () => {
    mount(
      <Field>
        <Input aria-label="texto" />
      </Field>,
    )
    expect(screen.getByLabelText('texto').hasAttribute('aria-invalid')).toBe(
      false,
    )
  })

  it('an explicit aria-invalid wins over the Field one', () => {
    mount(
      <Field data-invalid>
        <Input
          aria-label="texto"
          aria-invalid={false}
        />
      </Field>,
    )
    expect(screen.getByLabelText('texto').getAttribute('aria-invalid')).toBe(
      'false',
    )
  })
})
