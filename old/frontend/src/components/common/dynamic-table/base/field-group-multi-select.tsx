import { GroupMultiSelect } from '#/components/common/selectors'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldGroupMultiSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  /** Group to hide (e.g. the group being edited itself, so it does not include itself). */
  readonly excludeId?: string
  /** Hides the system groups (see `GroupMultiSelect`). */
  readonly excludeSystem?: boolean
}

export function FieldGroupMultiSelect({
  label,
  placeholder,
  disabled,
  required,
  excludeId,
  excludeSystem,
}: FieldGroupMultiSelectProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } = useFieldValidation<
    Array<string> | string
  >('FieldGroupMultiSelect')

  // The same field may have been filled as a string by a single selector
  // before "Permitir múltiplos" was turned on (it is the case of the `defaultValue` of a
  // USER_GROUP field). Normalizes instead of silently rendering empty.
  const selectedIds = KitFieldValue.ids(field.value)

  return (
    <Field
      data-slot="field-group-multi-select"
      data-testid="field-group-multi-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <GroupMultiSelect
        id={field.name}
        required={required}
        disabled={disabled}
        value={selectedIds}
        onValueChange={(value) => {
          field.onChange(value)
        }}
        placeholder={placeholder}
        excludeId={excludeId}
        excludeSystem={excludeSystem}
        aria-label={label}
      />
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
