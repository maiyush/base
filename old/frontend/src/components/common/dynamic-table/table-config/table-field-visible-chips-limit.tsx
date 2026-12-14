import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

type TableFieldVisibleChipsLimitProps = {
  readonly label?: string
  readonly disabled?: boolean
}

// Unlike the generic `FieldNumber`: here empty must stay `null`
// ("no limit") instead of becoming 0.
export function TableFieldVisibleChipsLimit({
  label = m.kit_table_field_visible_chips_limit_limit_chips_shown(),
  disabled,
}: TableFieldVisibleChipsLimitProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<number | null>(
    'TableFieldVisibleChipsLimit',
  )

  return (
    <Field
      data-slot="table-field-visible-chips-limit"
      data-testid="table-field-visible-chips-limit"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <NumberField
        id={field.name}
        name={field.name}
        min={1}
        disabled={disabled}
        value={field.value ?? null}
        onValueChange={(limit) => field.onChange(limit)}
      >
        <NumberFieldInput
          data-testid="table-field-visible-chips-limit-input"
          placeholder={m.kit_table_field_visible_chips_limit_no_limit_shows_all()}
          onBlur={field.onBlur}
        />
      </NumberField>
      <FieldDescription>
        {m.kit_table_field_visible_chips_limit_number_selected_items_shown_before()}
      </FieldDescription>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
