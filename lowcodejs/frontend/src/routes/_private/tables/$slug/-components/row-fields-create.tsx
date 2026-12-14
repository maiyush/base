import type { UseFormReturn } from 'react-hook-form'

import { RowFormFieldCell } from '#/components/common/dynamic-field/render-row-form-field'
import { TableRowHtmlContentField } from '#/components/common/dynamic-field/table-row-html-content-field'
import { FieldGroup } from '#/components/ui/field'
import { FIELD_TYPE } from '#/lib/entity'
import { isManagedRelationship } from '#/lib/table'
import type { RowValues } from '#/lib/table'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

/**
 * The fields of a record, built at runtime from the table
 * configuration. The rules are the form resolver (`RowFormSchema.resolver`),
 * built from the same fields by the shared `RowSchemaBuilder`.
 */
export function RowFormFields({
  form,
  fields,
  tableSlug,
  rowId,
}: {
  readonly form: UseFormReturn<RowValues>
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly tableSlug: string
  readonly rowId?: string
}): React.JSX.Element {
  return (
    <FieldGroup
      className="flex-row flex-wrap gap-4 p-3 sm:p-2"
      data-testid="create-row-fields"
    >
      {fields.map((field) => {
        // A native (_id, creator, createdAt) is not edited.
        if (field.native) return null

        // Reaction, evaluation and group are not form fields; the group has its own
        // repeater.
        if (
          field.type === FIELD_TYPE.REACTION ||
          field.type === FIELD_TYPE.EVALUATION ||
          field.type === FIELD_TYPE.FIELD_GROUP
        ) {
          return null
        }
        // Only N:N 'manage' is rendered by the repeater (RelationshipRowsInline);
        // 1:1/1:N fall into the direct link combobox below.
        if (isManagedRelationship(field)) {
          return null
        }

        if (field.type === FIELD_TYPE.HTML_CONTENT) {
          return (
            <div
              key={field._id}
              className="w-full"
            >
              <TableRowHtmlContentField field={field} />
            </div>
          )
        }

        return (
          <RowFormFieldCell
            key={field._id}
            field={field}
            control={form.control}
            options={{ tableSlug, relationship: true, rowId }}
          />
        )
      })}
    </FieldGroup>
  )
}
