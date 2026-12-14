import { EyeIcon, EyeSlashIcon, WarningIcon } from '@phosphor-icons/react'
import type React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { FIELD_TYPE } from '#/lib/entity'
import {
  DATE_FORMAT_OPTIONS,
  FIELD_TYPE_OPTIONS,
  TEXT_FORMAT_OPTIONS,
  TEXT_LONG_FORMAT_OPTIONS,
} from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import type { TableFileImportColumnValues } from './file-import-values'

/**
 * The type label as the user sees it.
 *
 * "Seleção" and "Tags" do not exist in `FIELD_TYPE` — they are the same `DROPDOWN` with
 * a different `multiple`. Translating here is what lets the screen speak the
 * brief language without inventing a type in the enum.
 */
function typeLabel(column: TableFileImportColumnValues): string {
  if (column.type === FIELD_TYPE.DROPDOWN && column.multiple)
    return m.import_column_type_tags()
  if (column.type === FIELD_TYPE.DROPDOWN)
    return m.import_column_type_selection()

  const option = FIELD_TYPE_OPTIONS.find((item) => item.value === column.type)
  return option?.label ?? column.type
}

// "Texto curto" alone did not say whether the column would go as e-mail, decimal or CPF:
// the inference got it right and the screen looked like it had recognized nothing.
const FORMAT_LABEL = new Map<string, string>(
  [
    ...TEXT_FORMAT_OPTIONS,
    ...TEXT_LONG_FORMAT_OPTIONS,
    ...DATE_FORMAT_OPTIONS,
  ].map((option) => [option.value, option.label]),
)

function formatLabel(format: string | null): string | undefined {
  if (!format) return undefined
  return FORMAT_LABEL.get(format)
}

/** Type and format together ("Texto curto · Decimal"), as the column will be created. */
export function fieldLabel(column: TableFileImportColumnValues): string {
  const format = formatLabel(column.format)
  if (!format) return typeLabel(column)
  return `${typeLabel(column)} · ${format}`
}

/** The preview header: name and how the column will be created. */
export function previewColumnsOf(
  columns: ReadonlyArray<TableFileImportColumnValues>,
): Array<{ name: string; included: boolean }> {
  return columns.map((column) => ({
    name: `${column.name} · ${fieldLabel(column)}`,
    included: column.included,
  }))
}

type FileImportColumnItemProps = {
  readonly column: TableFileImportColumnValues
  readonly isSelected: boolean
  /** `true` when it is a RELATIONSHIP without a chosen target. */
  readonly isIncomplete: boolean
  readonly onSelect: () => void
  readonly onToggleIncluded: () => void
}

/**
 * A row of the step 3 fields list.
 *
 * The eye stays **outside** the selection button: nesting `<button>` in `<button>` is
 * invalid HTML and the click on the eye would bubble up to the selection.
 */
export function FileImportColumnItem({
  column,
  isSelected,
  isIncomplete,
  onSelect,
  onToggleIncluded,
}: FileImportColumnItemProps): React.JSX.Element {
  let toggleLabel: string = m.import_column_skip()
  if (!column.included) toggleLabel = m.import_column_include()

  return (
    <li
      data-slot="file-import-column-item"
      data-testid={'file-import-column-item-'.concat(String(column.index))}
      data-selected={isSelected || undefined}
      data-excluded={!column.included || undefined}
      className="flex items-center gap-1 rounded-md border px-2 py-1.5 transition-colors data-selected:border-primary data-selected:bg-primary/5 data-excluded:opacity-60"
    >
      <Button
        variant="ghost"
        onClick={onSelect}
        // The screen reader announces which column is open in the side panel.
        aria-current={isSelected || undefined}
        data-testid={'file-import-column-select-'.concat(String(column.index))}
        className="h-auto min-w-0 flex-1 flex-col items-start justify-start gap-0.5 whitespace-normal rounded-none border-0 p-0 text-left font-normal hover:bg-transparent active:not-aria-[haspopup]:translate-y-0 dark:hover:bg-transparent"
      >
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium">{column.name}</span>
          {isIncomplete && (
            <WarningIcon
              className="shrink-0 text-destructive"
              aria-hidden={false}
              role="img"
              aria-label={m.tables_file_import_column_item_relationship_without_target_table()}
            />
          )}
        </span>
        <Badge
          variant="secondary"
          className="text-caption"
        >
          {fieldLabel(column)}
        </Badge>
      </Button>

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={toggleLabel}
        title={toggleLabel}
        data-testid={'file-import-column-toggle-'.concat(String(column.index))}
        onClick={onToggleIncluded}
      >
        {column.included && <EyeIcon />}
        {!column.included && <EyeSlashIcon />}
      </Button>
    </li>
  )
}
