import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { numberFieldText } from '#/lib/br-number'

type FieldNumberProps = {
  readonly label: string
  readonly placeholder?: string
  readonly description?: React.ReactNode
  readonly disabled?: boolean
  readonly min?: number
  readonly max?: number
  readonly step?: number
  /** Goes straight to the `NumberField` (a port prints without grouping). */
  readonly format?: React.ComponentProps<typeof NumberField>['format']
  /**
   * How the form keeps the value: `number` (null when empty) or the `text`
   * that a payload converts later (the settings form).
   */
  readonly valueType?: 'number' | 'text'
  readonly testId?: string
  /** Extra control after the input (a unit, a hint button). */
  readonly children?: React.ReactNode
}

/** A number bound to the form, typed and read in pt-BR. */
export function FieldNumber({
  label,
  placeholder,
  description,
  disabled,
  min,
  max,
  step,
  format,
  valueType = 'number',
  testId,
  children,
}: FieldNumberProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId, describedBy } = useFieldValidation<
    number | string | null
  >('FieldNumber')

  const value = KitFieldValue.number(field.value)

  const { ref: inputRef } = field
  return (
    <Field
      data-slot="field-number"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {description && <FieldDescription>{description}</FieldDescription>}
      <NumberField
        disabled={disabled}
        id={field.name}
        name={field.name}
        min={min}
        max={max}
        step={step}
        format={format}
        value={value}
        onValueChange={(next) => {
          if (valueType === 'text') {
            field.onChange(numberFieldText(next))
            return
          }
          field.onChange(next)
        }}
      >
        <NumberFieldInput
          data-testid={testId}
          ref={inputRef}
          placeholder={placeholder}
          onBlur={field.onBlur}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
        />
      </NumberField>
      {children}
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
