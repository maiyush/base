import { SwitchCard } from '#/components/common/switch-card'
import { Field, FieldError } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { USER_STATUS } from '#/lib/entity'
import type { ValueOf } from '@lowcodejs/shared'

type FieldSwitchProps = {
  readonly label: string
  readonly description?: string
  readonly disabled?: boolean
}

export function FieldSwitch({
  label,
  description,
  disabled,
}: FieldSwitchProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<ValueOf<typeof USER_STATUS>>('FieldSwitch')

  return (
    <Field
      data-slot="field-switch"
      data-testid="field-switch"
      data-invalid={isInvalid}
    >
      <SwitchCard
        data-testid="field-switch"
        id={field.name}
        title={label}
        description={description}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        checked={field.value === USER_STATUS.ACTIVE}
        onCheckedChange={(checked) => {
          let nextStatus: ValueOf<typeof USER_STATUS> = USER_STATUS.INACTIVE
          if (checked) {
            nextStatus = USER_STATUS.ACTIVE
          }
          field.onChange(nextStatus)
        }}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
