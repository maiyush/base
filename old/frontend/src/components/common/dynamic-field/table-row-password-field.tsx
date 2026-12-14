import { EyeClosedIcon, EyeIcon, LockKeyIcon } from '@phosphor-icons/react'
import React from 'react'

import { Field, FieldError } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowPasswordFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowPasswordField({
  field,
  disabled,
}: TableRowPasswordFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
    describedBy,
  } = useFieldValidation<string>('TableRowPasswordField')
  const [showPassword, setShowPassword] = React.useState(false)

  let inputType = 'password'
  let toggleIcon = <EyeIcon />
  if (showPassword) {
    inputType = 'text'
    toggleIcon = <EyeClosedIcon />
  }

  return (
    <Field
      data-slot="table-row-password-field"
      data-testid="table-row-password-input"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <InputGroup data-disabled={disabled}>
        <InputGroupInput
          data-testid="table-row-password-input"
          disabled={disabled}
          id={formField.name}
          name={formField.name}
          type={inputType}
          placeholder={m.rows_field_type_placeholder({
            field: resolveFieldLabel(field, 'form').toLowerCase(),
          })}
          value={formField.value || ''}
          onBlur={formField.onBlur}
          onChange={(e) => formField.onChange(e.target.value)}
          aria-invalid={isInvalid}
          aria-required={field.required || undefined}
          aria-describedby={describedBy}
        />
        <InputGroupAddon>
          <LockKeyIcon />
        </InputGroupAddon>
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            disabled={disabled}
            type="button"
            aria-label={m.rows_table_row_password_field_show_password()}
            aria-pressed={showPassword}
            size="icon-xs"
            className="cursor-pointer"
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {toggleIcon}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
