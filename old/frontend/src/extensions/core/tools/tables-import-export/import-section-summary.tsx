import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Field, FieldDescription, FieldError } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { slugify } from '#/lib/field-slug'
import { formatDateIn } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'

import type { ImportFileContent, summarizeFile } from './import-section-file'

/** File summary label/value pair: dimmed label, highlighted value. */
const SUMMARY_ITEM =
  'gap-0 [&>dd]:font-medium [&>dt]:font-normal [&>dt]:text-muted-foreground'

type ImportFileSummaryProps = {
  fileContent: ImportFileContent
  summary: ReturnType<typeof summarizeFile>
  exportTypeLabel: string
  isDataOnly: boolean
  dataNeedsReexport: boolean
  tableNames: Record<string, string>
  conflictingTableSlugs: Set<string>
  isPending: boolean
  onTableNameChange: (originalSlug: string, value: string) => void
}

export function ImportFileSummary({
  fileContent,
  summary,
  exportTypeLabel,
  isDataOnly,
  dataNeedsReexport,
  tableNames,
  conflictingTableSlugs,
  isPending,
  onTableNameChange,
}: ImportFileSummaryProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 p-3 rounded-md border bg-muted/50">
      <div className="flex items-center gap-2 text-sm text-success">
        <CheckCircleIcon className="size-4" />
        <span className="font-medium">
          {m.import_export_import_section_valid_file()}
        </span>
      </div>

      <DescriptionList className="grid-cols-2 gap-2">
        <DescriptionItem
          label={m.import_export_import_section_exported()}
          className={SUMMARY_ITEM}
        >
          {fileContent.header.exportedBy ?? m.common_not_provided()}
        </DescriptionItem>
        <DescriptionItem
          label={m.common_type()}
          className={SUMMARY_ITEM}
        >
          {exportTypeLabel}
        </DescriptionItem>
        <DescriptionItem
          label={m.import_export_import_section_tables()}
          className={SUMMARY_ITEM}
        >
          {summary.tables.length}
        </DescriptionItem>
        <DescriptionItem
          label={m.import_export_import_section_fields()}
          className={SUMMARY_ITEM}
        >
          {summary.totalFields}
        </DescriptionItem>
        <DescriptionItem
          label={m.import_export_import_section_menus()}
          className={SUMMARY_ITEM}
        >
          {summary.menus.length}
        </DescriptionItem>
        <DescriptionItem
          label={m.common_date()}
          className={SUMMARY_ITEM}
        >
          {fileContent.header.exportedAt &&
            formatDateIn(fileContent.header.exportedAt, 'dd/MM/yyyy')}
          {!fileContent.header.exportedAt && m.common_not_provided()}
        </DescriptionItem>
      </DescriptionList>

      {isDataOnly && (
        <div className="flex flex-col gap-2 pt-2 border-t text-sm">
          {dataNeedsReexport && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertDescription>
                {m.import_export_import_section_file_exported_earlier_version_does()}
              </AlertDescription>
            </Alert>
          )}
          {!dataNeedsReexport && (
            <div className="text-muted-foreground">
              {m.import_export_import_section_data_inserted_into_these_existing()}
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {summary.tables.map((t, index) => (
              <li
                key={`${t.slug}-${index}`}
                className="flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-medium truncate">{t.name}</p>
                  {!t.slugMissing && (
                    <p className="font-mono text-xs text-muted-foreground">
                      /{t.slug}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {m.import_export_import_section_rows_count({
                    rows: t.rows,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!isDataOnly && (
        <div className="flex flex-col gap-2 pt-2 border-t text-sm">
          <div className="text-muted-foreground">
            {m.import_export_import_section_tables_import_adjust_name_if()}
          </div>
          <ul className="flex flex-col gap-3">
            {summary.tables.map((t) => {
              const value = tableNames[t.slug] ?? t.name
              const previewSlug = slugify(value) || t.slug
              const isConflicting = conflictingTableSlugs.has(t.slug)
              return (
                <li key={t.slug}>
                  <Field
                    data-invalid={isConflicting}
                    className="gap-1"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={m.import_export_import_section_name_table({
                          name: t.name,
                        })}
                        value={value}
                        onChange={(e) =>
                          onTableNameChange(t.slug, e.target.value)
                        }
                        placeholder={m.import_export_import_section_table_name()}
                        maxLength={40}
                        disabled={isPending}
                        className="h-8"
                      />
                      {t.rows > 0 && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {m.import_export_import_section_rows_count({
                            rows: t.rows,
                          })}
                        </span>
                      )}
                    </div>
                    <FieldDescription className="font-mono text-xs">
                      /{previewSlug}
                    </FieldDescription>
                    {isConflicting && (
                      <FieldError className="text-xs">
                        {m.import_export_import_section_already_exists_choose_another_name()}
                      </FieldError>
                    )}
                  </Field>
                </li>
              )
            })}
            {summary.menus.length > 0 && (
              <li className="pt-1 text-xs text-muted-foreground">
                {m.import_export_import_section_menu_items({
                  count: summary.menus.length,
                })}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
