import type { SelectItemData } from '#/components/ui/select'
import { RELATIONSHIP_ON_DELETE } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { FieldSelect } from '../base/field-select'

const ON_DELETE_LIST: ReadonlyArray<SelectItemData> = [
  {
    get label(): string {
      return m.fields_relationship_on_delete_set_null()
    },
    value: RELATIONSHIP_ON_DELETE.SET_NULL,
  },
  {
    get label(): string {
      return m.fields_relationship_on_delete_cascade()
    },
    value: RELATIONSHIP_ON_DELETE.CASCADE,
  },
  {
    get label(): string {
      return m.fields_relationship_on_delete_restrict()
    },
    value: RELATIONSHIP_ON_DELETE.RESTRICT,
  },
]

type TableFieldRelationshipOnDeleteSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
}

export function TableFieldRelationshipOnDeleteSelect({
  placeholder = m.kit_table_field_relationship_on_delete_select_select_behavior_delete(),
  ...props
}: TableFieldRelationshipOnDeleteSelectProps): React.JSX.Element {
  return (
    <FieldSelect
      slot="table-field-relationship-on-delete-select"
      placeholder={placeholder}
      items={ON_DELETE_LIST}
      {...props}
    />
  )
}
