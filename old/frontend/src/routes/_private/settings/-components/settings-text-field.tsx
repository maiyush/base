import type React from 'react'
import type { Control } from 'react-hook-form'

import {
  FieldNumber,
  FieldSecret,
  FieldSelect,
  FieldText,
} from '#/components/common/dynamic-table'
import type { SelectItemData } from '#/components/ui/select'
import { AppField } from '#/integrations/react-hook-form/app-field'
import type { Merge } from '@lowcodejs/shared'

import type {
  SettingFormField,
  SettingUpdateFormValues,
} from './settings-constants'

/** The Setting fields the form keeps as text. */
type SettingTextFieldName = {
  [K in SettingFormField]: SettingUpdateFormValues[K] extends string ? K : never
}[SettingFormField]

type SettingsTextFieldProps = {
  readonly control: Control<SettingUpdateFormValues>
  readonly name: SettingTextFieldName
  readonly label: string
  readonly description?: React.ReactNode
  readonly placeholder: string
  readonly testId: string
  readonly disabled: boolean
  readonly type?: 'url'
  /** When present, the field is a secret with the show/hide button. */
  readonly toggleLabel?: string
  readonly toggleTestId?: string
}

/** Text (or secret) field of a settings card. */
export function SettingsTextField({
  control,
  name,
  label,
  description,
  placeholder,
  testId,
  disabled,
  type,
  toggleLabel,
  toggleTestId,
}: SettingsTextFieldProps): React.JSX.Element {
  if (toggleLabel) {
    return (
      <AppField
        name={name}
        control={control}
      >
        <FieldSecret
          label={label}
          description={description}
          placeholder={placeholder}
          testId={testId}
          disabled={disabled}
          toggleLabel={() => toggleLabel}
          toggleTestId={toggleTestId}
        />
      </AppField>
    )
  }
  return (
    <AppField
      name={name}
      control={control}
    >
      <FieldText
        slot="settings-text-field"
        label={label}
        description={description}
        placeholder={placeholder}
        testId={testId}
        disabled={disabled}
        type={type}
      />
    </AppField>
  )
}

/**
 * Numeric field of a settings card. The form keeps the text (the
 * payload converts); `format` goes straight to `NumberField` (the SMTP port
 * comes out without a thousands separator).
 */
export function SettingsNumberField({
  control,
  name,
  label,
  placeholder,
  testId,
  disabled,
  format,
}: Merge<
  Pick<
    SettingsTextFieldProps,
    'control' | 'name' | 'label' | 'placeholder' | 'testId' | 'disabled'
  >,
  { readonly format?: React.ComponentProps<typeof FieldNumber>['format'] }
>): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <FieldNumber
        label={label}
        placeholder={placeholder}
        testId={testId}
        disabled={disabled}
        min={0}
        format={format}
        valueType="text"
      />
    </AppField>
  )
}

/** Select with fixed options of a settings card (language, pagination). */
export function SettingsSelectField({
  control,
  name,
  label,
  description,
  placeholder,
  testId,
  disabled,
  items,
}: Merge<
  Pick<
    SettingsTextFieldProps,
    | 'control'
    | 'name'
    | 'label'
    | 'description'
    | 'placeholder'
    | 'testId'
    | 'disabled'
  >,
  { readonly items: ReadonlyArray<SelectItemData> }
>): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <FieldSelect
        slot="settings-select-field"
        label={label}
        description={description}
        placeholder={placeholder}
        testId={testId}
        disabled={disabled}
        items={items}
        triggerClassName="w-full max-w-xs"
      />
    </AppField>
  )
}
