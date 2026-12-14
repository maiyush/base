import { SwitchCard } from '#/components/common/switch-card'
import { Field, FieldError } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldBooleanSwitchProps = {
  readonly label: React.ReactNode
  readonly description?: string
  readonly disabled?: boolean
  readonly className?: string
}

export function FieldBooleanSwitch({
  label,
  description,
  disabled,
  className,
}: FieldBooleanSwitchProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<boolean>('FieldBooleanSwitch')

  return (
    <Field
      data-slot="field-boolean-switch"
      data-testid="field-boolean-switch"
      data-invalid={isInvalid}
    >
      <SwitchCard
        data-testid="field-boolean-switch"
        id={field.name}
        className={className}
        title={label}
        description={description}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        checked={field.value}
        onCheckedChange={(checked) => {
          field.onChange(checked)
        }}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
