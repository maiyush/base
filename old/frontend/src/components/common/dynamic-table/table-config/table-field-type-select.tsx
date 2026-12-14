import { FIELD_TYPE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import { FieldSelect } from '../base/field-select'

type TableFieldTypeSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly blockedTypes?: ReadonlyArray<string>
  readonly required?: boolean
  readonly onTypeChange?: (type: string) => void
}

export function TableFieldTypeSelect({
  placeholder = m.kit_table_field_type_select_select_field_type(),
  blockedTypes = [],
  onTypeChange,
  ...props
}: TableFieldTypeSelectProps): React.JSX.Element {
  return (
    <FieldSelect
      slot="table-field-type-select"
      placeholder={placeholder}
      items={FIELD_TYPE_OPTIONS.filter(
        (item) => !blockedTypes.includes(item.value),
      )}
      touchOnChange
      onValueChange={onTypeChange}
      {...props}
    />
  )
}
