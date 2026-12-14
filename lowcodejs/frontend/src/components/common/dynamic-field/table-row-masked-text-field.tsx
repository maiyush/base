import { FingerprintIcon, PhoneIcon } from '@phosphor-icons/react'
import { useMaskInput } from 'use-mask-input'

import { Field, FieldError } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { FIELD_FORMAT } from '#/lib/entity'
import { getMaskConfig } from '#/lib/field-masks'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowMaskedTextFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

function getFormatIcon(format: string | null | undefined): React.JSX.Element {
  if (format === FIELD_FORMAT.PHONE) return <PhoneIcon />
  return <FingerprintIcon />
}

export function TableRowMaskedTextField({
  field,
  disabled,
}: TableRowMaskedTextFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
    describedBy,
  } = useFieldValidation<string>('TableRowMaskedTextField')

  // The RHF `ref` goes through the hook `register`, and does not vanish under the mask one:
  // focus on the first field with an error still works (_doc-lib/use-mask-input.md#shadcn).
  // The state keeps what is typed; the payload strips the mask through `.parse()`
  // (`MaskedText.stored` in `lib/table.ts`), and the value saved as digits is
  // shown again masked by the engine itself.
  const maskRef = useMaskInput({
    mask: getMaskConfig(field.format),
    register: formField.ref,
  })

  return (
    <Field
      data-slot="table-row-masked-text-field"
      data-testid="table-row-masked-input"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <InputGroup data-disabled={disabled}>
        <InputGroupInput
          ref={maskRef}
          value={formField.value || ''}
          onChange={(event) => formField.onChange(event.target.value)}
          data-testid="table-row-masked-input"
          onBlur={formField.onBlur}
          disabled={disabled}
          id={formField.name}
          name={formField.name}
          placeholder={m.rows_field_type_placeholder({
            field: resolveFieldLabel(field, 'form').toLowerCase(),
          })}
          aria-invalid={isInvalid}
          aria-required={field.required || undefined}
          aria-describedby={describedBy}
        />
        <InputGroupAddon>{getFormatIcon(field.format)}</InputGroupAddon>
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
