import { SwitchCard } from '#/components/common/switch-card'
import { Field, FieldError } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldChoiceSwitchProps = {
  readonly label: string
  readonly description?: React.ReactNode
  readonly disabled?: boolean
  /** The value the form keeps with the switch on. */
  readonly on: string
  /** The value the form keeps with the switch off. */
  readonly off: string
  /** The switch `id`; the field name when absent. */
  readonly id?: string
  readonly testId?: string
}

/**
 * A switch card over a field of two text values (`local`/`s3`): on and off map
 * to the two choices, so the form keeps the value the API takes.
 */
export function FieldChoiceSwitch({
  label,
  description,
  disabled,
  on,
  off,
  id,
  testId,
}: FieldChoiceSwitchProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('FieldChoiceSwitch')

  return (
    <Field
      data-slot="field-choice-switch"
      data-invalid={isInvalid}
    >
      <SwitchCard
        data-testid={testId}
        id={id ?? field.name}
        title={label}
        description={description}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        checked={field.value === on}
        onCheckedChange={(checked) => {
          let next = off
          if (checked) next = on
          field.onChange(next)
        }}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
