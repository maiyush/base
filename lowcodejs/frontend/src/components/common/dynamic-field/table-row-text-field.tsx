import { EnvelopeIcon, LinkIcon } from '@phosphor-icons/react'
import React from 'react'

import { Field, FieldError } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { blocksNumericKey } from '#/lib/br-number'
import { FIELD_FORMAT } from '#/lib/entity'
import {
  getInputModeForFormat,
  getInputTypeForFormat,
  isFormatMasked,
  isPasswordFormat,
} from '#/lib/field-masks'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'
import { TableRowMaskedTextField } from './table-row-masked-text-field'
import { TableRowPasswordField } from './table-row-password-field'

type TableRowTextFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

// Only a meaningful format gets an icon: the plain text `T` and the number
// `#` repeated what the field itself already says.
function getFormatIcon(
  format: string | null | undefined,
): React.JSX.Element | null {
  if (format === FIELD_FORMAT.EMAIL) {
    return <EnvelopeIcon />
  }
  if (format === FIELD_FORMAT.URL) return <LinkIcon />
  return null
}

function TableRowTextFieldDefault({
  field,
  disabled,
}: TableRowTextFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
    describedBy,
  } = useFieldValidation<string>('TableRowTextFieldDefault')

  const inputType = getInputTypeForFormat(field.format)
  const inputMode = getInputModeForFormat(field.format)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (blocksNumericKey(field.format, e)) e.preventDefault()
  }

  const formatIcon = getFormatIcon(field.format)

  return (
    <Field
      data-slot="table-row-text-field"
      data-testid="table-row-text-input"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <InputGroup data-disabled={disabled}>
        <InputGroupInput
          data-testid="table-row-text-input"
          disabled={disabled}
          id={formField.name}
          name={formField.name}
          type={inputType}
          inputMode={inputMode}
          placeholder={m.rows_field_type_placeholder({
            field: resolveFieldLabel(field, 'form').toLowerCase(),
          })}
          value={formField.value || ''}
          onBlur={formField.onBlur}
          onChange={(e) => formField.onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-invalid={isInvalid}
          aria-required={field.required || undefined}
          aria-describedby={describedBy}
        />
        {formatIcon && <InputGroupAddon>{formatIcon}</InputGroupAddon>}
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

export function TableRowTextField({
  field,
  disabled,
}: TableRowTextFieldProps): React.JSX.Element {
  if (isPasswordFormat(field.format)) {
    return (
      <TableRowPasswordField
        field={field}
        disabled={disabled}
      />
    )
  }

  if (isFormatMasked(field.format)) {
    return (
      <TableRowMaskedTextField
        field={field}
        disabled={disabled}
      />
    )
  }

  return (
    <TableRowTextFieldDefault
      field={field}
      disabled={disabled}
    />
  )
}
