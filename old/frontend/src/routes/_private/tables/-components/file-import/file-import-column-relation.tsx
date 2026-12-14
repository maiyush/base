import React from 'react'

import { TableCombobox } from '#/components/common/dynamic-table'
import { FieldCombobox } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { FILE_IMPORT_ON_MISSING, FILE_IMPORT_RELATION_MODE } from '#/lib/entity'
import {
  FILE_IMPORT_DELIMITER_OPTIONS,
  FILE_IMPORT_ON_MISSING_OPTIONS,
} from '#/lib/labels'
import { choice } from '#/lib/list-search'
import { m } from '#/paraglide/messages.js'
import type { TableImportRelationConfig } from '@lowcodejs/shared'

import type { TableFileImportColumnValues } from './file-import-values'
import { defaultRelation, toDelimiter } from './file-import-values'

type FileImportColumnRelationProps = {
  readonly column: TableFileImportColumnValues
  readonly onChange: (patch: Partial<TableFileImportColumnValues>) => void
}

/**
 * The Relationship panel: where the column points to.
 *
 * The comboboxes used are the **raw** `TableCombobox` and `FieldCombobox`, not
 * the `TableFieldRelationship*Select` wrappers of the rest of the project: those
 * require being inside an `AppField`, and `relation` is a nullable object
 * inside an array — the `columns.N.relation.targetTableId` path only exists
 * after the column becomes a relationship. Here editing is by patch, like the
 * rest of the column panel.
 */
export function FileImportColumnRelation({
  column,
  onChange,
}: FileImportColumnRelationProps): React.JSX.Element {
  const relation = column.relation ?? defaultRelation(column.name)

  // `FieldCombobox` asks for the table **slug**, and `TableCombobox` returns the
  // id in the first argument and the slug in the second. The slug does not go in the payload,
  // so it lives only here.
  const [targetSlug, setTargetSlug] = React.useState<string>('')

  const patch = (
    next: Partial<NonNullable<TableFileImportColumnValues['relation']>>,
  ): void => {
    onChange({ relation: { ...relation, ...next } })
  }

  return (
    <FieldGroup
      data-slot="file-import-column-relation"
      data-testid="file-import-column-relation"
      className="gap-3"
    >
      <Tabs
        value={relation.mode}
        onValueChange={(value) => patch({ mode: toRelationMode(value) })}
      >
        <TabsList className="w-full">
          <TabsTrigger
            value={FILE_IMPORT_RELATION_MODE.CREATE_NEW}
            data-testid="file-import-relation-create-tab"
          >
            {m.tables_file_import_column_relation_create_new_table()}
          </TabsTrigger>
          <TabsTrigger
            value={FILE_IMPORT_RELATION_MODE.LINK_EXISTING}
            data-testid="file-import-relation-link-tab"
          >
            {m.tables_file_import_column_relation_use_existing_one()}
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value={FILE_IMPORT_RELATION_MODE.CREATE_NEW}
          className="flex flex-col gap-3"
        >
          <Field>
            <FieldLabel htmlFor="file-import-relation-name">
              {m.tables_file_import_column_relation_name_table_create()}
            </FieldLabel>
            <Input
              id="file-import-relation-name"
              data-testid="file-import-relation-name"
              value={relation.targetTableName ?? ''}
              maxLength={40}
              onChange={(event) =>
                patch({ targetTableName: event.target.value })
              }
            />
            <FieldDescription>
              {m.tables_file_import_column_relation_one_record_per_distinct_value()}
            </FieldDescription>
          </Field>
        </TabsContent>

        <TabsContent
          value={FILE_IMPORT_RELATION_MODE.LINK_EXISTING}
          className="flex flex-col gap-3"
        >
          <Field>
            <FieldLabel htmlFor="file-import-relation-table">
              {m.tables_file_import_column_relation_target_table()}
            </FieldLabel>
            <TableCombobox
              id="file-import-relation-table"
              value={relation.targetTableId ?? ''}
              onValueChange={(value, slug) => {
                setTargetSlug(slug ?? '')
                // Switching tables invalidates the match field: it belongs to the
                // previous table.
                patch({ targetTableId: value, matchFieldId: null })
              }}
            />
          </Field>

          {targetSlug && (
            <Field>
              <FieldLabel htmlFor="file-import-relation-field">
                {m.tables_file_import_column_relation_field_matches_cell_value()}
              </FieldLabel>
              <FieldCombobox
                id="file-import-relation-field"
                tableSlug={targetSlug}
                value={relation.matchFieldId ?? ''}
                onValueChange={(value) => patch({ matchFieldId: value })}
              />
            </Field>
          )}

          {!targetSlug && relation.targetTableId && (
            <FieldDescription>
              {m.tables_file_import_column_relation_choose_table_again()}
            </FieldDescription>
          )}

          <Field>
            <FieldLabel htmlFor="file-import-relation-on-missing">
              {m.tables_file_import_column_relation_value_without_matching_record()}
            </FieldLabel>
            <Select
              items={FILE_IMPORT_ON_MISSING_OPTIONS}
              value={relation.onMissing}
              onValueChange={(value) =>
                patch({ onMissing: toOnMissing(value) })
              }
            >
              <SelectTrigger
                id="file-import-relation-on-missing"
                data-testid="file-import-relation-on-missing"
              >
                <SelectValue
                  placeholder={m.tables_file_import_column_relation_select_behavior()}
                />
              </SelectTrigger>
              <SelectContent />
            </Select>
          </Field>
        </TabsContent>
      </Tabs>

      <Field>
        <FieldLabel htmlFor="file-import-relation-delimiter">
          {m.tables_file_import_column_relation_separator_inside_cell()}
        </FieldLabel>
        <Select
          items={FILE_IMPORT_DELIMITER_OPTIONS}
          value={column.delimiter ?? ''}
          onValueChange={(value) => onChange({ delimiter: toDelimiter(value) })}
        >
          <SelectTrigger
            id="file-import-relation-delimiter"
            data-testid="file-import-relation-delimiter"
          >
            <SelectValue
              placeholder={m.tables_file_import_column_relation_no_separator()}
            />
          </SelectTrigger>
          <SelectContent />
        </Select>
        <FieldDescription>
          {m.tables_file_import_column_relation_fill_when_cell_points_more()}
        </FieldDescription>
      </Field>
    </FieldGroup>
  )
}

/** The `Tabs` value arrives as `unknown`; only two modes exist. */
function toRelationMode(value: unknown): TableImportRelationConfig['mode'] {
  return (
    choice(value, Object.values(FILE_IMPORT_RELATION_MODE)) ??
    FILE_IMPORT_RELATION_MODE.CREATE_NEW
  )
}

function toOnMissing(value: string): TableImportRelationConfig['onMissing'] {
  return (
    choice(value, Object.values(FILE_IMPORT_ON_MISSING)) ??
    FILE_IMPORT_ON_MISSING.CREATE
  )
}
