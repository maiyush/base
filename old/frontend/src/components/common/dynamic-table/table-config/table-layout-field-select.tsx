import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'

type TableLayoutFieldSelectProps = {
  readonly label: string
  /** Field prose. Goes in `FieldDescription`, never in a loose `<p>`. */
  readonly description?: string
  readonly placeholder?: string
  readonly emptyLabel?: string
  readonly disabled?: boolean
  readonly options: ReadonlyArray<{
    readonly label: string
    readonly value: string
  }>
}

export function TableLayoutFieldSelect({
  label,
  description,
  placeholder = m.kit_table_layout_field_select_automatic_first_field(),
  emptyLabel = m.kit_table_layout_field_select_automatic_first_field(),
  disabled,
  options,
}: TableLayoutFieldSelectProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'TableLayoutFieldSelect',
  )

  const items: Array<SelectItemData> = [
    { value: '__auto__', label: emptyLabel },
    ...options,
  ]

  return (
    <Field
      data-slot="table-layout-field-select"
      data-testid="table-layout-field-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <Select
        items={items}
        disabled={disabled}
        value={field.value || '__auto__'}
        onValueChange={(value) => {
          let nextValue = value
          if (value === '__auto__') {
            nextValue = ''
          }
          field.onChange(nextValue)
        }}
      >
        {/* `id` bound to the label `htmlFor`: without it the label was not
            associated with any control — clicking did not open the select and the screen
            reader did not announce it. */}
        <SelectTrigger id={field.name}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
