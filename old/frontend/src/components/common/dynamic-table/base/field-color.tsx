import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldColorProps = {
  readonly label: string
}

/** A color picker bound to the form, with the hex value beside it. */
export function FieldColor({ label }: FieldColorProps): React.JSX.Element {
  const { field } = useFieldValidation<string>('FieldColor')
  const { ref: inputRef } = field
  return (
    <Field
      data-slot="field-color"
      className="flex-row items-center gap-3"
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <Input
        ref={inputRef}
        id={field.name}
        name={field.name}
        type="color"
        value={field.value}
        onBlur={field.onBlur}
        onChange={(e) => field.onChange(e.target.value)}
        className="h-8 w-12 rounded border bg-transparent p-0"
      />
      <span className="text-xs text-muted-foreground">{field.value}</span>
    </Field>
  )
}
