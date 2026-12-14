import { m } from '#/paraglide/messages.js'

import { FieldSelect } from '../base/field-select'

type TableOrderSelectFieldProps = {
  readonly label: string
  readonly description?: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly options: ReadonlyArray<{
    readonly label: string
    readonly value: string
  }>
}

export function TableOrderSelectField({
  placeholder = m.kit_table_order_select_field_select_sorting(),
  options,
  ...props
}: TableOrderSelectFieldProps): React.JSX.Element {
  return (
    <FieldSelect
      slot="table-order-select-field"
      placeholder={placeholder}
      items={options}
      {...props}
    />
  )
}
