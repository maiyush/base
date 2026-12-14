import { UserMultiSelect } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

type FieldOwnerSelectProps = {
  readonly label: string
  readonly disabled?: boolean
}

// Owner change. Reuses UserMultiSelect, but keeps only the last selection
// (single-select behavior over the existing component).
export function FieldOwnerSelect({
  label,
  disabled,
}: FieldOwnerSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('FieldOwnerSelect')
  const value = field.value

  const selected: Array<string> = []
  if (value) selected.push(value)

  return (
    <Field
      data-slot="field-owner-select"
      data-testid="field-owner-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <FieldDescription>
        {m.kit_field_owner_select_owner_has_full_access_table()}
      </FieldDescription>
      <UserMultiSelect
        id={field.name}
        disabled={disabled}
        value={selected}
        onValueChange={(ids) => {
          const last = ids[ids.length - 1]
          field.onChange(last ?? '')
        }}
        placeholder={m.kit_field_owner_select_select_owner()}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
