import { FIELD_TYPE } from '#/lib/entity'
import {
  DATE_FORMAT_OPTIONS,
  TEXT_FORMAT_OPTIONS,
  TEXT_LONG_FORMAT_OPTIONS,
} from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import { FieldSelect } from '../base/field-select'

const FORMAT_OPTIONS_MAP = {
  [FIELD_TYPE.TEXT_SHORT]: TEXT_FORMAT_OPTIONS,
  [FIELD_TYPE.TEXT_LONG]: TEXT_LONG_FORMAT_OPTIONS,
  [FIELD_TYPE.DATE]: DATE_FORMAT_OPTIONS,
} as const

type TableFieldFormatSelectProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly fieldType: keyof typeof FORMAT_OPTIONS_MAP
  readonly required?: boolean
}

export function TableFieldFormatSelect({
  placeholder = m.kit_table_field_format_select_select_format(),
  fieldType,
  ...props
}: TableFieldFormatSelectProps): React.JSX.Element {
  return (
    <FieldSelect
      slot="table-field-format-select"
      placeholder={placeholder}
      items={FORMAT_OPTIONS_MAP[fieldType]}
      {...props}
    />
  )
}
