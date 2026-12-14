import type { SelectItemData } from '#/components/ui/select'
import { m } from '#/paraglide/messages.js'

import { FieldSelect } from '../base/field-select'

const ORDER_LIST: ReadonlyArray<SelectItemData> = [
  {
    get label(): string {
      return m.fields_relationship_order_asc()
    },
    value: 'asc',
  },
  {
    get label(): string {
      return m.fields_relationship_order_desc()
    },
    value: 'desc',
  },
]

type TableFieldRelationshipOrderSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function TableFieldRelationshipOrderSelect({
  placeholder = m.kit_table_field_relationship_order_select_select_order(),
  ...props
}: TableFieldRelationshipOrderSelectProps): React.JSX.Element {
  return (
    <FieldSelect
      slot="table-field-relationship-order-select"
      placeholder={placeholder}
      items={ORDER_LIST}
      {...props}
    />
  )
}
