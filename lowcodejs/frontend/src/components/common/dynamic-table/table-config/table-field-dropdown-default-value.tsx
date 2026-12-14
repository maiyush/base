import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldDropdownResponse } from '@lowcodejs/shared'

/** The Select item that represents "no default value" (the value becomes ''). */
const NONE = '__none__'

type TableFieldOptionDefaultValueProps = {
  /** The caller `data-slot` and `data-testid`: each field keeps its own. */
  readonly slot: string
  readonly label?: string
  readonly disabled?: boolean
  readonly options: ReadonlyArray<{
    readonly id: string
    readonly label: string
  }>
}

/**
 * The "Valor padrao" of the option fields (dropdown and category): the id of an
 * option, or '' for none. It was the same body in both, changing only the list.
 */
export function TableFieldOptionDefaultValue({
  slot,
  label = m.kit_table_field_dropdown_default_value_default_value(),
  disabled,
  options,
}: TableFieldOptionDefaultValueProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(slot)

  const value = field.value ?? ''

  const handleChange = (val: string): void => {
    let nextValue = val
    if (val === NONE) nextValue = ''
    field.onChange(nextValue)
    field.onBlur()
  }

  const items: Array<SelectItemData> = [
    {
      value: NONE,
      label: (
        <span className="text-muted-foreground">
          {m.kit_table_field_dropdown_default_value_no_default_value()}
        </span>
      ),
    },
    ...options.map((opt) => ({ value: opt.id, label: opt.label })),
  ]

  return (
    <Field
      data-slot={slot}
      data-testid={slot}
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <Select
        items={items}
        value={value || NONE}
        onValueChange={handleChange}
        disabled={disabled || options.length === 0}
      >
        <SelectTrigger id={field.name}>
          <SelectValue
            placeholder={m.kit_table_field_dropdown_default_value_no_default_value()}
          />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}

type TableFieldDropdownDefaultValueProps = {
  readonly label?: string
  readonly disabled?: boolean
  readonly dropdown: ReadonlyArray<WorkspaceFieldDropdownResponse>
}

export function TableFieldDropdownDefaultValue({
  dropdown,
  ...props
}: TableFieldDropdownDefaultValueProps): React.JSX.Element {
  return (
    <TableFieldOptionDefaultValue
      slot="table-field-dropdown-default-value"
      options={dropdown}
      {...props}
    />
  )
}
