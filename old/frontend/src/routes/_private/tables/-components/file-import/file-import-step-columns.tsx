import type React from 'react'
import { useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import {
  FieldText,
  TableFieldFormatSelect,
  TableFieldTypeSelect,
} from '#/components/common/dynamic-table'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useTableFileImportPreviewColumnMutation } from '#/integrations/tanstack-query/mutations/table'
import { FILE_IMPORT_BLOCKED_TYPES } from '#/lib/constant'
import { FIELD_TYPE } from '#/lib/entity'
import { swallowHTTPError } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import {
  FileImportColumnItem,
  previewColumnsOf,
} from './file-import-column-item'
import { FileImportColumnOptions } from './file-import-column-options'
import { FileImportColumnRelation } from './file-import-column-relation'
import { useFileImport } from './file-import-context'
import { FileImportPreview } from './file-import-preview'
import {
  defaultRelation,
  isRelationIncomplete,
  optionsFromAnalysis,
} from './file-import-values'
import type {
  TableFileImportColumnValues,
  TableFileImportFormValues,
} from './file-import-values'

/** The types whose `format` `TableFieldFormatSelect` knows how to list. */
const TYPES_WITH_FORMAT = [
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
] as const

type FileImportStepColumnsProps = {
  readonly form: UseFormReturn<TableFileImportFormValues>
}

/**
 * Step 3: the column → field mapping.
 *
 * Switching a column type fires a recompute **of that column** on the
 * backend, not of the whole file: without the chosen separator, the distinct
 * values of a Tags column are the whole cell (`"a,b"`) instead of the
 * tokens, and the options list would come out wrong.
 */
export function FileImportStepColumns({
  form,
}: FileImportStepColumnsProps): React.JSX.Element {
  const { analysis, importId, selectedColumn, setSelectedColumn } =
    useFileImport('FileImportStepColumns')

  const columns = useWatch({ control: form.control, name: 'columns' })

  const preview = useTableFileImportPreviewColumnMutation({
    onError(error) {
      handleApiError(error, {
        context:
          m.feedback_file_import_step_columns_error_recalculating_column(),
      })
    },
  })

  const position = columns.findIndex(
    (column) => column.index === selectedColumn,
  )
  const selected = columns[position]

  function patchColumn(
    index: number,
    patch: Partial<TableFileImportColumnValues>,
  ): void {
    const current = form.getValues(`columns.${index}`)
    form.setValue(
      `columns.${index}`,
      { ...current, ...patch },
      {
        shouldDirty: true,
        shouldValidate: true,
      },
    )
  }

  /**
   * Redoes the analysis of a column and returns the recomputed options.
   *
   * Only `DROPDOWN` needs it: for the rest, the initial analysis already answers and scanning
   * the column again would be wasted work.
   */
  async function recalculate(
    index: number,
    column: TableFileImportColumnValues,
  ): Promise<void> {
    if (!importId) return
    if (column.type !== FIELD_TYPE.DROPDOWN) return

    // The mutation `onError` already showed the toast: the rejection stops here.
    try {
      const result = await preview.mutateAsync({
        importId,
        columnIndex: column.index,
        type: column.type,
        delimiter: column.delimiter,
        normalizeCase: column.normalizeCase,
      })
      patchColumn(index, { options: optionsFromAnalysis(result.column) })
    } catch (error) {
      swallowHTTPError(error)
    }
  }

  /**
   * What changes **together** with the type.
   *
   * The type itself was already saved: `TableFieldTypeSelect` calls the
   * `Controller` `field.onChange` before this callback. Here only what
   * belongs to the old type is left — format, options and relationship —, which would stay
   * hanging on a field that no longer uses it.
   */
  function changeType(index: number): void {
    const current = form.getValues(`columns.${index}`)
    const source = analysis?.columns.find(
      (item) => item.index === current.index,
    )

    let options: TableFileImportColumnValues['options'] = []
    if (current.type === FIELD_TYPE.DROPDOWN && source) {
      options = optionsFromAnalysis(source)
    }

    let relation: TableFileImportColumnValues['relation'] = null
    if (current.type === FIELD_TYPE.RELATIONSHIP) {
      relation = current.relation ?? defaultRelation(current.name)
    }

    patchColumn(index, { format: '', options, relation })

    // The analysis only tokenized when it suggested Tags itself; turning into DROPDOWN
    // with a separator picked afterwards, its options are the whole cell
    // and no row would match on import.
    if (current.type === FIELD_TYPE.DROPDOWN && current.delimiter) {
      void recalculate(index, { ...current, options })
    }
  }

  if (!analysis || columns.length === 0) {
    return (
      <Empty data-testid="file-import-step-columns-empty">
        <EmptyHeader>
          <EmptyTitle>
            {m.tables_file_import_step_columns_no_column_found()}
          </EmptyTitle>
          <EmptyDescription>
            {m.tables_file_import_step_columns_go_back_previous_step_check()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div
      data-testid="file-import-step-columns"
      className="flex min-h-0 flex-col gap-4 p-4 lg:flex-row"
    >
      <div className="flex w-full shrink-0 flex-col gap-2 lg:w-1/4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium">
            {m.tables_file_import_step_columns_fields()}
          </h3>
          <span className="text-xs text-muted-foreground">
            {columns.filter((column) => column.included).length}{' '}
            {m.tables_file_import_step_columns_of()} {columns.length}
          </span>
        </div>

        <ul className="flex max-h-panel flex-col gap-1.5 overflow-auto lg:max-h-none">
          {columns.map((column, index) => (
            <FileImportColumnItem
              key={column.index}
              column={column}
              isSelected={column.index === selectedColumn}
              isIncomplete={isRelationIncomplete(column)}
              onSelect={() => setSelectedColumn(column.index)}
              onToggleIncluded={() =>
                patchColumn(index, { included: !column.included })
              }
            />
          ))}
        </ul>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {selected && position >= 0 && (
          <FieldGroup
            data-testid="file-import-column-panel"
            className="gap-3 rounded-md border p-3"
          >
            <AppField
              name={`columns.${position}.name`}
              control={form.control}
            >
              <FieldText
                label={m.tables_file_import_step_columns_field_name()}
                placeholder={m.tables_file_import_step_columns_field_name_target()}
                required
              />
            </AppField>

            <AppField
              name={`columns.${position}.type`}
              control={form.control}
            >
              <TableFieldTypeSelect
                label={m.common_type()}
                blockedTypes={FILE_IMPORT_BLOCKED_TYPES}
                onTypeChange={() => changeType(position)}
                required
              />
            </AppField>

            {hasFormat(selected.type) && (
              <AppField
                name={`columns.${position}.format`}
                control={form.control}
              >
                <TableFieldFormatSelect
                  label={m.tables_file_import_step_columns_format()}
                  fieldType={selected.type}
                />
              </AppField>
            )}

            {selected.type === FIELD_TYPE.DROPDOWN && (
              <FileImportColumnOptions
                column={selected}
                distinctCount={
                  analysis.columns.find(
                    (source) => source.index === selected.index,
                  )?.distinctCount ?? 0
                }
                isRecalculating={preview.status === 'pending'}
                onChange={(patch) => patchColumn(position, patch)}
                onRecalculate={() => {
                  void recalculate(
                    position,
                    form.getValues(`columns.${position}`),
                  )
                }}
              />
            )}

            {selected.type === FIELD_TYPE.RELATIONSHIP && (
              <FileImportColumnRelation
                column={selected}
                onChange={(patch) => patchColumn(position, patch)}
              />
            )}

            {!selected.included && (
              <p className="text-sm text-muted-foreground">
                {m.tables_file_import_step_columns_field_marked_not_imported()}
              </p>
            )}
          </FieldGroup>
        )}

        {!selected && (
          <Empty className="flex-none border p-4">
            <EmptyHeader>
              <EmptyDescription>
                {m.tables_file_import_step_columns_select_field_left_configure_type()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium">{m.common_preview()}</h3>
          <FileImportPreview
            columns={previewColumnsOf(columns)}
            rows={analysis.previewRows}
            highlightIndex={position}
          />
        </div>
      </div>
    </div>
  )
}

function hasFormat(type: string): type is (typeof TYPES_WITH_FORMAT)[number] {
  return TYPES_WITH_FORMAT.some((entry) => entry === type)
}
