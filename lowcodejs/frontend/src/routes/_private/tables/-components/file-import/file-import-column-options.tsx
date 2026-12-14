import { ArrowsMergeIcon, TrashIcon, WarningIcon } from '@phosphor-icons/react'
import type React from 'react'

import { SwitchCard } from '#/components/common/switch-card'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { FILE_IMPORT_SELECT_WARN_THRESHOLD } from '#/lib/constant'
import { FILE_IMPORT_DELIMITER_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import { FileImportMergeSheet } from './file-import-merge-sheet'
import { toDelimiter } from './file-import-values'
import type {
  TableFileImportColumnValues,
  TableFileImportOption,
} from './file-import-values'

type FileImportColumnOptionsProps = {
  readonly column: TableFileImportColumnValues
  /**
   * How many distinct values the column really has. The `options` stop at
   * 200 (the analyzer cap), so counting by them never went past the limit
   * and the alert below did not show.
   */
  readonly distinctCount: number
  /** `true` while the backend recomputes the column distinct values. */
  readonly isRecalculating: boolean
  readonly onChange: (patch: Partial<TableFileImportColumnValues>) => void
  /** Redoes the column analysis with the current separator and normalization. */
  readonly onRecalculate: () => void
}

/**
 * The Seleção and Tags panel: the field options come from the column distinct
 * values.
 *
 * `TableFieldDropdownOptions` does **not** fit here, despite being the options
 * editor of the rest of the project: it works with `Dropdown`
 * (`{ id, label, color }`) and would lose `values`, which is what links each spelling
 * of the spreadsheet to the option. Without it the "SP" cell would stop matching the
 * "São Paulo" option and the row would come in empty, silently.
 */
export function FileImportColumnOptions({
  column,
  distinctCount,
  isRecalculating,
  onChange,
  onRecalculate,
}: FileImportColumnOptionsProps): React.JSX.Element {
  const rename = (index: number, label: string): void => {
    const next = column.options.map((option, position) => {
      if (position !== index) return option
      return { ...option, label }
    })
    onChange({ options: next })
  }

  const remove = (index: number): void => {
    onChange({
      options: column.options.filter((_option, position) => position !== index),
    })
  }

  const totalDistinct = Math.max(distinctCount, column.options.length)

  return (
    <FieldGroup
      data-slot="file-import-column-options"
      data-testid="file-import-column-options"
      className="gap-3"
    >
      <SwitchCard
        id="file-import-multiple"
        data-testid="file-import-multiple-switch"
        title={m.tables_file_import_column_options_accepts_multiple_values()}
        description={m.tables_file_import_column_options_when_column_becomes_tags_each()}
        checked={column.multiple}
        onCheckedChange={(checked) => onChange({ multiple: checked })}
      />

      {column.multiple && (
        <Field data-testid="file-import-delimiter-field">
          <FieldLabel htmlFor="file-import-delimiter">
            {m.tables_file_import_column_options_separator_inside_cell()}
          </FieldLabel>
          <Select
            items={FILE_IMPORT_DELIMITER_OPTIONS}
            value={column.delimiter ?? ''}
            onValueChange={(value) => {
              onChange({ delimiter: toDelimiter(value) })
              onRecalculate()
            }}
          >
            <SelectTrigger id="file-import-delimiter">
              <SelectValue
                placeholder={m.tables_file_import_column_options_select_separator()}
              />
            </SelectTrigger>
            <SelectContent />
          </Select>
          <FieldDescription>
            {m.tables_file_import_column_options_what_makes()} <code>a, b</code>{' '}
            {m.tables_file_import_column_options_become_two_tags_instead_single()}
          </FieldDescription>
        </Field>
      )}

      <SwitchCard
        id="file-import-normalize"
        data-testid="file-import-normalize-switch"
        title={m.tables_file_import_column_options_group_ignoring_case()}
        description={m.tables_file_import_column_options_sp_sp_become_same_option()}
        checked={column.normalizeCase}
        onCheckedChange={(checked) => {
          onChange({ normalizeCase: checked })
          onRecalculate()
        }}
      />

      {totalDistinct > FILE_IMPORT_SELECT_WARN_THRESHOLD && (
        <Alert data-testid="file-import-options-warning">
          <WarningIcon />
          <AlertDescription>
            {m.tables_file_import_column_options_distinct_values_above_usually_free(
              { totalDistinct, FILE_IMPORT_SELECT_WARN_THRESHOLD },
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">
            {m.tables_file_import_column_options_options()}{' '}
            <Badge variant="secondary">{column.options.length}</Badge>
          </span>

          <FileImportMergeSheet
            columnName={column.name}
            options={column.options}
            onSave={(options: Array<TableFileImportOption>) =>
              onChange({ options })
            }
            render={
              <Button
                variant="outline"
                size="sm"
                data-testid="file-import-merge-btn"
                disabled={column.options.length < 2}
              />
            }
          >
            <ArrowsMergeIcon data-icon="inline-start" />
            {m.tables_file_import_column_options_merge()}
          </FileImportMergeSheet>
        </div>

        {/* The height cap goes on the viewport: on the Root it does not limit the
            content, which has a percentage height. */}
        <ScrollArea className="rounded-md border max-h-72">
          <ul className="flex flex-col gap-1.5 p-2">
            {column.options.map((option, index) => (
              // The key is the source spelling, not the label: the label is what
              // the input edits, and with it in the key each typed letter remounted
              // the `<li>` and the input lost focus.
              <li
                key={option.values.join('\u0000') || String(index)}
                className="flex items-center gap-1.5"
              >
                <Input
                  value={option.label}
                  aria-label={m.import_column_option_label({
                    position: index + 1,
                  })}
                  data-testid={'file-import-option-'.concat(String(index))}
                  onChange={(event) => rename(index, event.target.value)}
                  className="h-8"
                />
                {option.values.length > 1 && (
                  <Badge
                    variant="outline"
                    title={option.values.join(' · ')}
                  >
                    {m.tables_file_import_column_options_spellings({
                      count: option.values.length,
                    })}
                  </Badge>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={m.tables_file_import_column_options_remove_option(
                    { label: option.label },
                  )}
                  data-testid={'file-import-option-remove-'.concat(
                    String(index),
                  )}
                  onClick={() => remove(index)}
                >
                  <TrashIcon />
                </Button>
              </li>
            ))}

            {column.options.length === 0 && !isRecalculating && (
              <li className="p-2 text-sm text-muted-foreground">
                {m.tables_file_import_column_options_no_value_found_column()}
              </li>
            )}

            {isRecalculating && (
              <li className="p-2 text-sm text-muted-foreground">
                {m.tables_file_import_column_options_recalculating_values()}
              </li>
            )}
          </ul>
        </ScrollArea>

        <FieldDescription>
          {m.tables_file_import_column_options_removing_option_does_not_delete()}
        </FieldDescription>
      </div>
    </FieldGroup>
  )
}
