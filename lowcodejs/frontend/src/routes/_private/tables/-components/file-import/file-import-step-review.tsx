import { WarningIcon } from '@phosphor-icons/react'
import type React from 'react'
import { useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import { TableStyleSelectField } from '#/components/common/dynamic-table'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '#/components/ui/item'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  FIELD_TYPE,
  FILE_IMPORT_RELATION_MODE,
  TABLE_STYLE,
} from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { fieldLabel, previewColumnsOf } from './file-import-column-item'
import { useFileImport } from './file-import-context'
import { FileImportPreview } from './file-import-preview'
import { firstIncompleteRelation } from './file-import-values'
import type { TableFileImportFormValues } from './file-import-values'

type FileImportStepReviewProps = {
  readonly form: UseFormReturn<TableFileImportFormValues>
}

/**
 * Step 4: what will be created, before creating.
 *
 * The "display mode" stays here and not on step 2 because it only makes sense after
 * the fields exist — a gallery without a file field is a list with
 * room to spare. The offered styles are the same as manual creation: the
 * other five (Kanban, Calendário, Card, Mosaico, Fórum) require a dedicated
 * field the spreadsheet cannot provide by itself.
 */
export function FileImportStepReview({
  form,
}: FileImportStepReviewProps): React.JSX.Element {
  const { analysis, upload } = useFileImport('FileImportStepReview')

  const columns = useWatch({ control: form.control, name: 'columns' })
  const listName = useWatch({ control: form.control, name: 'listName' })

  const included = columns.filter((column) => column.included)
  const incomplete = firstIncompleteRelation(columns)

  const newTables = included.filter(
    (column) =>
      column.type === FIELD_TYPE.RELATIONSHIP &&
      column.relation?.mode === FILE_IMPORT_RELATION_MODE.CREATE_NEW,
  )

  return (
    <div
      data-testid="file-import-step-review"
      className="flex min-h-0 flex-col gap-4 p-4 lg:flex-row"
    >
      <div className="flex w-full shrink-0 flex-col gap-4 lg:w-1/4">
        <Item variant="outline">
          <ItemContent className="min-w-0">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">
              {m.tables_file_import_step_review_table()}
            </span>
            <ItemTitle className="w-full truncate text-base">
              {listName}
            </ItemTitle>
            <ItemDescription>
              {m.tables_file_import_step_review_fields_records({
                count: included.length,
                value: analysis?.dataRowCount ?? 0,
              })}
            </ItemDescription>
            {upload && (
              <span className="truncate text-xs text-muted-foreground">
                {m.tables_file_import_step_review_of_name({
                  name: upload.file.name,
                })}
              </span>
            )}
          </ItemContent>
        </Item>

        <AppField
          name="style"
          control={form.control}
        >
          <TableStyleSelectField
            label={m.tables_file_import_step_review_display_mode()}
            allowedStyles={[
              TABLE_STYLE.LIST,
              TABLE_STYLE.GALLERY,
              TABLE_STYLE.DOCUMENT,
            ]}
            required
          />
        </AppField>

        {newTables.length > 0 && (
          <div
            data-testid="file-import-review-new-tables"
            className="flex flex-col gap-2 rounded-md border p-3"
          >
            <span className="text-xs uppercase tracking-wide text-muted-foreground">
              {m.tables_file_import_step_review_also_created()}
            </span>
            {newTables.map((column) => (
              <span
                key={column.index}
                className="truncate text-sm"
              >
                {column.relation?.targetTableName}
              </span>
            ))}
          </div>
        )}

        {incomplete && (
          <Alert data-testid="file-import-review-warning">
            <WarningIcon />
            <AlertDescription>
              {m.tables_file_import_step_review_field_relationship_without({
                name: incomplete.name,
              })}
            </AlertDescription>
          </Alert>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">
            {m.tables_file_import_step_review_fields()}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {included.map((column) => (
              <li key={column.index}>
                <Badge variant="secondary">
                  {column.name} · {fieldLabel(column)}
                  {column.type === FIELD_TYPE.DROPDOWN &&
                    ` (${column.options.length})`}
                </Badge>
              </li>
            ))}
          </ul>
          {included.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {m.tables_file_import_step_review_no_field_marked_import_go()}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium">{m.common_preview()}</h3>
          <FileImportPreview
            columns={previewColumnsOf(columns)}
            rows={analysis?.previewRows ?? []}
          />
        </div>
      </div>
    </div>
  )
}
