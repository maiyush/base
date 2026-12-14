import { TABLE_STYLE } from '#/lib/entity'
import { TABLE_STYLE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { ValueOf } from '@lowcodejs/shared'

import { FieldSelect } from '../base/field-select'

/** Styles that only show when the screen asks for them through `allowedStyles`. */
const OPT_IN_STYLES = new Set<string>([
  TABLE_STYLE.MOSAIC,
  TABLE_STYLE.CARD,
  TABLE_STYLE.KANBAN,
  TABLE_STYLE.FORUM,
  TABLE_STYLE.CALENDAR,
])

type TableStyleSelectFieldProps = {
  readonly label: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly allowedStyles?: ReadonlyArray<ValueOf<typeof TABLE_STYLE>>
}

export function TableStyleSelectField({
  label,
  placeholder = m.kit_table_style_select_field_select_display_style(),
  disabled,
  required,
  allowedStyles,
}: TableStyleSelectFieldProps): React.JSX.Element {
  const allowedValues =
    allowedStyles ??
    TABLE_STYLE_OPTIONS.filter(
      (option) => !OPT_IN_STYLES.has(option.value),
    ).map((option) => option.value)

  const items = TABLE_STYLE_OPTIONS.filter((option) =>
    allowedValues.includes(option.value),
  )

  return (
    <FieldSelect
      slot="table-style-select-field"
      label={label}
      placeholder={placeholder}
      disabled={disabled}
      required={required}
      items={items}
    />
  )
}
