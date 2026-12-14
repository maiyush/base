import { UploadIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useQueries } from '@tanstack/react-query'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useImportElapsed } from '#/hooks/use-import-elapsed'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useTableImportSocket } from '#/hooks/use-table-import-socket'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableImportMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { splitCommaList } from '#/lib/comma-list'
import { settle } from '#/lib/detached'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { readerText } from '#/lib/dom-target'
import { slugify } from '#/lib/field-slug'
import { handleApiError } from '#/lib/handle-api-error'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'

import { ImportConflictsAlert } from './import-section-conflicts'
import {
  EXPORT_TYPE_LABEL,
  importSummary,
  isImportFile,
  isImportTableError,
  readArchivePackage,
  summarizeFile,
} from './import-section-file'
import type { ImportFileContent, ImportTableBody } from './import-section-file'
import { ImportProgressModal } from './import-section-progress-modal'
import { ImportFileSummary } from './import-section-summary'

export { summarizeFile }

const rootApi = getRouteApi('__root__')

export function ImportTableSection(): React.JSX.Element {
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const [fileContent, setFileContent] =
    React.useState<ImportFileContent | null>(null)
  const [fileError, setFileError] = React.useState<string | null>(null)
  // The chosen `.zip`: goes up whole in the import, so the attachments come back.
  const [archive, setArchive] = React.useState<File | null>(null)
  // Editable name per table, keyed by the package ORIGINAL slug.
  const [tableNames, setTableNames] = React.useState<Record<string, string>>({})
  // Editable name per menu item, keyed by the menu ORIGINAL slug.
  const [menuNames, setMenuNames] = React.useState<Record<string, string>>({})
  const [conflicts, setConflicts] = React.useState<{
    tables: Array<string>
    menus: Array<string>
  } | null>(null)
  const navigate = useNavigate()
  const { baseUrl } = rootApi.useLoaderData()

  // Import progress. The bar follows the backend real events (via the
  // `/table-import` WebSocket); the elapsed time (`elapsed`) feeds a floor
  // that keeps the bar advancing smoothly between events.
  const jobIdRef = React.useRef<string | null>(null)
  const [activeJobId, setActiveJobId] = React.useState<string | null>(null)
  // Handle, and not `ref.click()`: the modal remounts (`key={nonce}`) in the same
  // commit and the trigger would not have a handler yet (see lib/dialog-handle).
  const progressRequest = useRequestedTarget<null, DialogHandle>(
    createDialogHandle,
  )
  const progressCloseRef = React.useRef<HTMLButtonElement>(null)
  const ws = useTableImportSocket(baseUrl, activeJobId)

  let summary: ReturnType<typeof summarizeFile> | null = null
  if (fileContent) summary = summarizeFile(fileContent)
  // "Data only" export: does not recreate structure, only inserts rows into
  // tables that already exist (matched by slug). There is no renaming in this mode.
  const isDataOnly = fileContent?.header.exportType === 'data'
  // Data files exported before the identity field (tableSlug):
  // there is no way to know which table to insert into, so it must be reexported.
  const dataNeedsReexport =
    isDataOnly && (summary?.tables.some((t) => t.slugMissing) ?? false)

  const resetState = (): void => {
    setFileError(null)
    setFileContent(null)
    setArchive(null)
    setTableNames({})
    setMenuNames({})
    setConflicts(null)
  }

  /** The package read from the file (the `.json` or the one inside the `.zip`) becomes the wizard summary. */
  function acceptPackage(text: string): boolean {
    const parsed: unknown = JSON.parse(text)

    if (!isImportFile(parsed)) {
      setFileError(m.import_export_file_invalid())
      return false
    }

    const parsedSummary = summarizeFile(parsed)
    if (parsedSummary.tables.length === 0) {
      setFileError(m.import_export_file_no_structure())
      return false
    }

    setFileContent(parsed)
    setTableNames(
      Object.fromEntries(parsedSummary.tables.map((t) => [t.slug, t.name])),
    )
    setMenuNames(
      Object.fromEntries(
        parsedSummary.menus.map((menu) => [menu.slug, menu.name]),
      ),
    )
    return true
  }

  async function acceptArchive(file: File): Promise<void> {
    try {
      const text = await readArchivePackage(file)
      if (text === null) {
        setFileError(m.import_export_archive_package_missing())
        return
      }
      if (acceptPackage(text)) setArchive(file)
    } catch {
      setFileError(m.import_export_archive_read_error())
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    resetState()

    if (!file) return

    const name = file.name.toLowerCase()
    if (name.endsWith('.zip')) {
      settle(acceptArchive(file))
      return
    }

    if (!name.endsWith('.json')) {
      setFileError(m.import_export_file_must_be_json())
      return
    }

    const reader = new FileReader()
    reader.onload = (event): void => {
      try {
        const result = readerText(event.target?.result)
        if (result === null) return
        acceptPackage(result)
      } catch {
        setFileError(m.import_export_file_read_error())
      }
    }
    reader.readAsText(file)
  }

  const updateTableName = (originalSlug: string, value: string): void => {
    setTableNames((prev) => ({ ...prev, [originalSlug]: value }))
    setConflicts(null)
  }

  const updateMenuName = (originalSlug: string, value: string): void => {
    setMenuNames((prev) => ({ ...prev, [originalSlug]: value }))
    setConflicts(null)
  }

  /**
   * The import body is the wizard's decision: renames, mode and the `jobId`
   * that correlates with the progress feed. The contract only sends it.
   */
  function buildImportBody(): ImportTableBody {
    // In the `.zip` the package goes inside the file; the body carries only the options.
    const body: ImportTableBody = {}
    if (!archive) body.fileContent = fileContent
    // Correlates with the WebSocket progress feed.
    if (jobIdRef.current) body.jobId = jobIdRef.current
    // In "data only" mode there is no renaming; the data goes into the existing tables
    // matched by slug. Renaming only applies to structure/full.
    if (!isDataOnly) {
      // Sends only the tables whose name was actually changed; the others
      // keep their original name/slug. Relationships are preserved by the
      // backend regardless of renaming.
      const renamed = (summary?.tables ?? [])
        .map((t) => ({
          slug: t.slug,
          name: (tableNames[t.slug] ?? t.name).trim(),
        }))
        .filter((t) => t.name && t.name !== originalNameOf(t.slug))
      if (renamed.length > 0) body.tables = renamed
      // Same for menu items, only the renamed ones. Already existing parent menus
      // are reused by the backend; only the leaf items can conflict.
      const renamedMenus = (summary?.menus ?? [])
        .map((menu) => ({
          slug: menu.slug,
          name: (menuNames[menu.slug] ?? menu.name).trim(),
        }))
        .filter(
          (menu) => menu.name && menu.name !== originalMenuNameOf(menu.slug),
        )
      if (renamedMenus.length > 0) body.menus = renamedMenus
    }
    return body
  }

  const importTable = useTableImportMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      resetState()
      if (fileInputRef.current) fileInputRef.current.value = ''

      await invalidateResources(client, [['tableLists'], ['menus']])

      let description = importSummary(data)
      if (data.restoredFiles !== undefined)
        description += `; ${m.import_export_summary_restored_files({ count: data.restoredFiles })}`
      toast.success(m.import_export_import_section_import_completed_2(), {
        description,
      })

      if (data.tables.length === 1) {
        void navigate({
          to: '/tables/$slug',
          params: { slug: data.slug },
        })
      }
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_import_section_error_importing_table(),
        codeHandlers: {
          IMPORT_CONFLICTS: (errorData) => {
            applyConflicts(
              splitCommaList(errorData.errors?.tables),
              splitCommaList(errorData.errors?.menus),
            )
          },
          TABLE_SLUG_ALREADY_EXISTS: (errorData) => {
            applyConflicts(splitCommaList(errorData.errors?.tables), [])
          },
          DUPLICATE_TABLE_SLUGS: (errorData) => {
            applyConflicts(splitCommaList(errorData.errors?.tables), [])
          },
          DUPLICATE_MENU_SLUGS: (errorData) => {
            applyConflicts([], splitCommaList(errorData.errors?.menus))
          },
        },
      })

      // Conflicts/validation have inline UI (above); closes the progress modal
      // so it does not cover it. Only an internal error (IMPORT_TABLE_ERROR) stays
      // visible in the modal, along with the WebSocket `error` event.
      //
      // Through the close button, and not only by resetting state: the Dialog is not
      // controlled, and `closeProgress` alone left the modal open with the
      // overlay swallowing the next click on "Importar".
      if (!isImportTableError(error)) progressCloseRef.current?.click()
    },
  })

  function originalNameOf(originalSlug: string): string {
    return summary?.tables.find((t) => t.slug === originalSlug)?.name ?? ''
  }

  function originalMenuNameOf(originalSlug: string): string {
    return summary?.menus.find((menu) => menu.slug === originalSlug)?.name ?? ''
  }

  // Only marks the conflicting items (tables and menus). Does NOT rename
  // automatically; the user chooses the new name. Auto-filling a
  // suffix gave the false impression that the conflict persisted even after
  // the suggestion was applied.
  function applyConflicts(
    tableSlugs: Array<string>,
    menuSlugs: Array<string>,
  ): void {
    setConflicts({ tables: tableSlugs, menus: menuSlugs })
  }

  function closeProgress(): void {
    setActiveJobId(null)
    jobIdRef.current = null
  }

  function startImport(): void {
    const id = uuid()
    jobIdRef.current = id
    setConflicts(null)
    setActiveJobId(id) // connects the socket (real record progress)
    progressRequest.request(null)
    // fires right away; the bar starts filling on click
    importTable.mutate({ body: buildImportBody(), archive })
  }

  // Progress stopwatch: feeds the time floor (`timeCreep`) while the
  // import is in progress. Stops when it completes or fails.
  const elapsed = useImportElapsed(
    activeJobId,
    !importTable.isSuccess && !importTable.isError,
  )

  const isPending = importTable.status === 'pending'

  // The slug conflict only showed after "Importar" (and after the server
  // rejected the whole package). Each table in the file is checked against the
  // existing ones by the typed name, with the slug it will generate. It is best
  // effort: the search is by name, and the server is still the last word.
  const debouncedNames = useDebouncedValue(tableNames, 400)
  let fileTables = summary?.tables ?? []
  if (isDataOnly) fileTables = []
  const candidates = fileTables.map((t) => {
    const name = (debouncedNames[t.slug] ?? t.name).trim()
    return { original: t.slug, name, slug: slugify(name) || t.slug }
  })
  const existing = useQueries({
    queries: candidates.map((candidate) => ({
      ...tablesQueryOptions({ search: candidate.name, perPage: 50 }),
      enabled: candidate.name.length > 0,
    })),
  })
  const preflightConflicts = candidates
    .filter((candidate, index) =>
      (existing[index]?.data?.data ?? []).some(
        (table) => table.slug === candidate.slug,
      ),
    )
    .map((candidate) => candidate.original)

  const allNamesFilled =
    summary !== null &&
    summary.tables.every((t) => (tableNames[t.slug] ?? '').trim().length > 0)

  const conflictingMenusFilled =
    conflicts === null ||
    conflicts.menus.every((slug) => (menuNames[slug] ?? '').trim().length > 0)

  // In "data only" mode there are no names to fill in; a valid file
  // with table identity (tableSlug) is enough.
  let canImport =
    Boolean(fileContent) &&
    allNamesFilled &&
    conflictingMenusFilled &&
    preflightConflicts.length === 0
  if (isDataOnly) canImport = Boolean(fileContent) && !dataNeedsReexport

  const conflictingTableSlugs = new Set([
    ...(conflicts?.tables ?? []),
    ...preflightConflicts,
  ])
  const conflictingMenuSlugs = conflicts?.menus ?? []

  const exportTypeLabel =
    EXPORT_TYPE_LABEL[fileContent?.header.exportType ?? '']?.() ??
    m.import_export_type_data()

  let importResult: typeof importTable.data | null = null
  if (importTable.isSuccess) importResult = importTable.data

  return (
    <>
      <Card data-testid="import-table-section">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UploadIcon className="size-5" />
            {m.import_export_import_section_import_table_s()}
          </CardTitle>
          <CardDescription>
            {m.import_export_import_section_load_json_file_exported_platform()}
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="import-file">
              {m.import_export_import_section_json_file()}
            </FieldLabel>
            <Input
              ref={fileInputRef}
              id="import-file"
              type="file"
              accept=".json,.zip"
              onChange={handleFileChange}
              disabled={isPending}
              className="cursor-pointer"
            />
          </Field>

          {fileError && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertDescription>{fileError}</AlertDescription>
            </Alert>
          )}

          {fileContent && summary && (
            <ImportFileSummary
              fileContent={fileContent}
              summary={summary}
              exportTypeLabel={exportTypeLabel}
              isDataOnly={isDataOnly}
              dataNeedsReexport={dataNeedsReexport}
              tableNames={tableNames}
              conflictingTableSlugs={conflictingTableSlugs}
              isPending={isPending}
              onTableNameChange={updateTableName}
            />
          )}

          {conflicts && (
            <ImportConflictsAlert
              conflicts={conflicts}
              conflictingMenuSlugs={conflictingMenuSlugs}
              menuNames={menuNames}
              originalMenuNameOf={originalMenuNameOf}
              isPending={isPending}
              onMenuNameChange={updateMenuName}
            />
          )}
        </CardContent>

        <CardFooter className="justify-end">
          <Button
            type="button"
            data-testid="import-table-submit-btn"
            disabled={!canImport || isPending}
            onClick={startImport}
          >
            {isPending && <Spinner data-icon="inline-start" />}
            {!isPending && <UploadIcon data-icon="inline-start" />}
            <span>{m.common_import()}</span>
          </Button>
        </CardFooter>
      </Card>

      <ImportProgressModal
        key={progressRequest.target?.nonce ?? 0}
        handle={progressRequest.handle}
        closeRef={progressCloseRef}
        onClose={closeProgress}
        elapsed={elapsed}
        progress={ws.progress}
        wsError={ws.error?.message ?? null}
        result={importResult}
        hardError={importTable.isError && isImportTableError(importTable.error)}
      />
    </>
  )
}
