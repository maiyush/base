import { DownloadIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'
import { toast } from 'sonner'

import { TableMultiSelect } from '#/components/common/dynamic-table'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import {
  useTableExportArchiveMutation,
  useTableExportMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import { splitCommaList } from '#/lib/comma-list'
import { downloadJson } from '#/lib/csv-export'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

export function ExportTableSection(): React.JSX.Element {
  const [tableIds, setTableIds] = React.useState<Array<string>>([])
  const [tables, setTables] = React.useState<Array<WorkspaceTableShowResponse>>(
    [],
  )
  const [includeStructure, setIncludeStructure] = React.useState(true)
  const [includeData, setIncludeData] = React.useState(false)
  const [includeFiles, setIncludeFiles] = React.useState(false)
  const [missingTables, setMissingTables] = React.useState<Array<string>>([])

  function computeExportType(): 'data' | 'full' | 'structure' {
    if (includeStructure && includeData) return 'full'
    if (includeData) return 'data'
    return 'structure'
  }
  const exportType = computeExportType()

  const canExport = tableIds.length > 0 && (includeStructure || includeData)

  const slugs = tables
    .filter((t) => tableIds.includes(t._id))
    .map((t) => t.slug)

  const onExportError = (error: unknown): void => {
    handleApiError(error, {
      context: m.feedback_export_section_error_exporting_table(),
      codeHandlers: {
        MISSING_RELATED_TABLES: (data) => {
          setMissingTables(splitCommaList(data.errors?.missingTables))
        },
      },
    })
  }

  const exportTable = useTableExportMutation({
    onSuccess(data) {
      let baseName = `lowcodejs-${slugs.length}-tabelas`
      const [onlySlug] = slugs
      if (slugs.length === 1 && onlySlug !== undefined) baseName = onlySlug
      downloadJson(
        data,
        `${baseName}-${exportType}-${new Date().toISOString().slice(0, 10)}.json`,
      )

      setMissingTables([])

      let description = m.import_export_export_section_tables_downloaded({
        count: data.tables.length,
      })
      if (data.menus.length > 0) {
        description = m.import_export_export_section_tables_and_menu_items({
          tables: data.tables.length,
          menus: data.menus.length,
        })
      }
      toast.success(
        m.import_export_export_section_table_s_exported_successfully(),
        { description },
      )
    },
    onError: onExportError,
  })

  // With the files the server returns a zip, which the browser downloads right away:
  // all that is left is counting what went in.
  const exportArchive = useTableExportArchiveMutation({
    onSuccess({ filesIncluded, filesSkipped }) {
      setMissingTables([])

      let description: string = m.import_export_export_section_files_included({
        count: filesIncluded,
      })
      if (filesSkipped > 0) {
        description = `${description}; ${m.import_export_export_section_files_skipped({ count: filesSkipped })}`
      }
      toast.success(
        m.import_export_export_section_table_s_exported_successfully(),
        { description },
      )
    },
    onError: onExportError,
  })

  const isPending =
    exportTable.status === 'pending' || exportArchive.status === 'pending'

  const runExport = (acknowledgeMissingRelationships: boolean): void => {
    const payload = { slugs, exportType, acknowledgeMissingRelationships }
    if (includeData && includeFiles) exportArchive.mutate(payload)
    else exportTable.mutate(payload)
  }

  // Exports only the selection, aware that the relationships to the tables
  // outside stay empty on import: the resend with the warning acknowledged.
  const exportAnyway = (): void => {
    runExport(true)
  }

  return (
    <Card data-testid="export-table-section">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <DownloadIcon className="size-5" />
          {m.import_export_export_section_export_table_s()}
        </CardTitle>
        <CardDescription>
          {m.import_export_export_section_select_one_more_tables_what()}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="export-tables">
              {m.import_export_export_section_tables()}
            </FieldLabel>
            <TableMultiSelect
              id="export-tables"
              value={tableIds}
              onValueChange={(ids, ts) => {
                setTableIds(ids)
                if (ts) setTables(ts)
                setMissingTables([])
              }}
              placeholder={m.import_export_export_section_select_one_more_tables()}
              disabled={isPending}
            />
          </Field>

          <FieldSet>
            <FieldLegend variant="label">
              {m.import_export_export_section_content()}
            </FieldLegend>
            <FieldGroup className="gap-3 rounded-md border p-3">
              <Field
                orientation="horizontal"
                data-disabled={isPending}
              >
                <Checkbox
                  id="export-structure"
                  checked={includeStructure}
                  onCheckedChange={(checked) =>
                    setIncludeStructure(checked === true)
                  }
                  disabled={isPending}
                />
                <FieldContent>
                  <FieldLabel htmlFor="export-structure">
                    {m.import_export_export_section_structure()}
                  </FieldLabel>
                  <FieldDescription className="text-xs">
                    {m.import_export_export_section_fields_groups_settings_layout_linked()}
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field
                orientation="horizontal"
                data-disabled={isPending}
              >
                <Checkbox
                  id="export-data"
                  checked={includeData}
                  onCheckedChange={(checked) => {
                    setIncludeData(checked === true)
                    // An attachment is a row value: without data, there is nothing to attach.
                    if (checked !== true) setIncludeFiles(false)
                  }}
                  disabled={isPending}
                />
                <FieldContent>
                  <FieldLabel htmlFor="export-data">
                    {m.import_export_export_section_data()}
                  </FieldLabel>
                  <FieldDescription className="text-xs">
                    {m.import_export_export_section_table_records_including()}
                  </FieldDescription>
                </FieldContent>
              </Field>
              <Field
                orientation="horizontal"
                data-disabled={isPending || !includeData}
              >
                <Checkbox
                  id="export-files"
                  data-testid="export-files-checkbox"
                  checked={includeFiles}
                  onCheckedChange={(checked) =>
                    setIncludeFiles(checked === true)
                  }
                  disabled={isPending || !includeData}
                />
                <FieldContent>
                  <FieldLabel htmlFor="export-files">
                    {m.import_export_export_section_attached_files()}
                  </FieldLabel>
                  <FieldDescription className="text-xs">
                    {m.import_export_export_section_attached_files_description()}
                  </FieldDescription>
                </FieldContent>
              </Field>
            </FieldGroup>
          </FieldSet>
        </FieldGroup>

        {missingTables.length > 0 && (
          <Alert variant="warning">
            <WarningCircleIcon />
            <AlertTitle>
              {m.import_export_export_section_relationships_outside_selection()}
            </AlertTitle>
            <AlertDescription>
              <p>
                {m.import_export_export_section_following_tables_referenced_but_were()}
              </p>
              <p className="font-mono text-xs">{missingTables.join(', ')}</p>
            </AlertDescription>
            <div className="col-start-2 flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() => setMissingTables([])}
              >
                {m.import_export_export_section_go_back_adjust_selection()}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isPending}
                onClick={exportAnyway}
              >
                {m.import_export_export_section_export_anyway()}
              </Button>
            </div>
          </Alert>
        )}
      </CardContent>

      <CardFooter className="justify-end">
        <Button
          type="button"
          data-testid="export-table-submit-btn"
          disabled={!canExport || isPending}
          onClick={() => {
            setMissingTables([])
            runExport(false)
          }}
        >
          {isPending && <Spinner data-icon="inline-start" />}
          {!isPending && <DownloadIcon data-icon="inline-start" />}
          <span>{m.common_export()}</span>
        </Button>
      </CardFooter>
    </Card>
  )
}
