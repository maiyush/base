import {
  ArrowLeftIcon,
  FilePlusIcon,
  PlusIcon,
  ShareNetworkIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import {
  Link,
  getRouteApi,
  useLocation,
  useRouter,
} from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { ChatSidebar, ChatTrigger } from '#/components/common/chat'
import { CsvDropdown } from '#/components/common/csv-dropdown'
import { TableStyleViewDropdown } from '#/components/common/dynamic-table'
import { ExtensionSlot } from '#/components/common/extension-slot'
import {
  ListShell,
  ListShellActions,
  ListShellBody,
  ListShellFilterTrigger,
  ListShellFooter,
  ListShellHeader,
  ListShellHeading,
} from '#/components/common/list-shell'
import { EmptyTrashDialog } from '#/components/common/permanent-delete-confirm-dialog'
import { LoadError, RestrictedEmpty } from '#/components/common/route-status'
import { TrashButton } from '#/components/common/trash-button'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useMenuDialog } from '#/hooks/use-menu-return-focus'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import { useTableChat } from '#/hooks/use-table-chat'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import {
  useTableRowsEmptyTrashMutation,
  useTableRowsExportCsvMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { rowsQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { formatFileSize } from '#/lib/br-number'
import { cn } from '#/lib/cn'
import {
  MetaDefault,
  ROW_FILE_BATCH_MAX_FILES,
  ROW_FILE_BATCH_MAX_SIZE,
} from '#/lib/constant'
import { CSV_EXPORT_FEEDBACK } from '#/lib/csv-export'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { headerSorter } from '#/lib/document-helpers'
import { isFileDrag, readDroppedFiles } from '#/lib/dropped-files'
import { PERMISSION_TARGET, TABLE_STYLE } from '#/lib/entity'
import { resolveKanbanListFieldSlugs } from '#/lib/kanban-helpers'
import {
  dynamicFilters,
  rememberListSearch,
  sortDirections,
} from '#/lib/list-search'
import { writeFeedback } from '#/lib/mutation-feedback'
import { copyTableLink } from '#/lib/share'
import { hasFillableFields } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  RowRawFilters,
  ValueOf,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { FileBatchDialog, acceptsFileBatch } from './file-batch'
import type { FileBatchFolder } from './file-batch/file-batch-content'
import { FilesFolderPanel } from './files/files-folder-panel'
import { filesFields, openFolderOf, spanAllFolders } from './files/files-layout'
import { GoogleDriveInsertMenu } from './google-drive/google-drive-insert-menu'
import { ImportCsvDialog } from './import-csv-dialog'
import { TableConfigurationDropdown } from './table-configuration'
import {
  TableCalendarViewSkeleton,
  TableCardViewSkeleton,
  TableDocumentViewSkeleton,
  TableForumViewSkeleton,
  TableGanttViewSkeleton,
  TableGridViewSkeleton,
  TableKanbanViewSkeleton,
  TableListViewSkeleton,
  TableMosaicViewSkeleton,
  TableSkeleton,
} from './table-views'
import { RowBulkActionsBar } from './table-views/row-bulk-actions-bar'
import { RowSelectionProvider } from './table-views/row-selection'
import type { TableViewProps } from './table-views/view-props'

const DROP_TOAST_ID = 'row-file-batch-drop'

const route = getRouteApi('/_private/tables/$slug/')

type TableViewEntry = {
  readonly skeleton: React.ComponentType
  /** Each view reads only the part of `TableViewProps` it needs. */
  readonly view: React.LazyExoticComponent<React.ComponentType<TableViewProps>>
}

const VIEW_MAP: Record<ValueOf<typeof TABLE_STYLE>, TableViewEntry> = {
  [TABLE_STYLE.LIST]: {
    skeleton: TableListViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-list-view')
      return { default: mod.TableListView }
    }),
  },
  [TABLE_STYLE.GALLERY]: {
    skeleton: TableGridViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-grid-view')
      return { default: mod.TableGridView }
    }),
  },
  [TABLE_STYLE.DOCUMENT]: {
    skeleton: TableDocumentViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-document-view')
      return { default: mod.TableDocumentView }
    }),
  },
  [TABLE_STYLE.CARD]: {
    skeleton: TableCardViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-card-view')
      return { default: mod.TableCardView }
    }),
  },
  [TABLE_STYLE.MOSAIC]: {
    skeleton: TableMosaicViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-mosaic-view')
      return { default: mod.TableMosaicView }
    }),
  },
  [TABLE_STYLE.KANBAN]: {
    skeleton: TableKanbanViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-kanban-view')
      return { default: mod.TableKanbanView }
    }),
  },
  [TABLE_STYLE.FORUM]: {
    skeleton: TableForumViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-forum-view')
      return { default: mod.TableForumView }
    }),
  },
  [TABLE_STYLE.CALENDAR]: {
    skeleton: TableCalendarViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-calendar-view')
      return { default: mod.TableCalendarView }
    }),
  },
  [TABLE_STYLE.GANTT]: {
    skeleton: TableGanttViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-gantt-view')
      return { default: mod.TableGanttView }
    }),
  },
  [TABLE_STYLE.FILES]: {
    skeleton: TableListViewSkeleton,
    view: React.lazy(async () => {
      const mod = await import('./table-views/table-files-view')
      return { default: mod.TableFilesView }
    }),
  },
}

/** The views without pagination: they draw every record within the screen height. */
const UNPAGED_STYLES = new Set<ValueOf<typeof TABLE_STYLE>>([
  TABLE_STYLE.KANBAN,
  TABLE_STYLE.DOCUMENT,
  TABLE_STYLE.FORUM,
  TABLE_STYLE.CALENDAR,
  TABLE_STYLE.GANTT,
])

export function TableRowsView(): React.JSX.Element {
  const user = useSession().user
  const isAuthenticated = Boolean(user)

  const { slug } = route.useParams()

  const search = route.useSearch()
  // The record "Voltar" reads this to reopen the list on the same page and with
  // the same filters.
  const searchStr = useLocation({ select: (location) => location.searchStr })
  // When opening a record the list is still mounted when the URL already is the
  // record one (`/row/<id>`): without checking the path, its query was kept
  // as the list one and "Voltar" landed on `/tables/<slug>?_id=`.
  const pathname = useLocation({ select: (location) => location.pathname })
  React.useEffect((): void => {
    if (pathname.replace(/\/$/, '') !== `/tables/${slug}`) return
    rememberListSearch(slug, searchStr)
  }, [slug, searchStr, pathname])
  const table = useQuery(tableQueryOptions(slug))
  const setting = useQuery(settingQueryOptions())
  const tableStyle = table.data?.style
  const shouldDisablePagination =
    tableStyle !== undefined && UNPAGED_STYLES.has(tableStyle)
  const perPageSetting = setting.data?.PAGINATION_PER_PAGE
  // What the API gets comes only from the checked keys. `useSearch` merges the
  // raw root search (which has no `validateSearch`) with this route one, so
  // `?$where=1` typed in the URL reached `/rows/paginated` and the export.
  // On the Documents layout a search or a filter spans every folder.
  let filters = dynamicFilters(search)
  if (table.data?.style === TABLE_STYLE.FILES)
    filters = spanAllFolders(table.data, search, filters)
  const apiSearch = {
    ...filters,
    ...sortDirections(search),
    page: search.page,
    perPage: search.perPage,
    trashed: search.trashed,
    favorites: search.favorites,
  }
  let page = search.page
  let perPage = search.perPage ?? perPageSetting ?? 20
  if (shouldDisablePagination) {
    // Views without pagination raise the cap to 100. The Kanban needs ALL the
    // records so as not to truncate a column; whoever decides that is the backend, by the
    // table style; the perPage that goes here is ignored there.
    page = 1
    perPage = 100
  }
  let fields: string | undefined
  if (tableStyle === TABLE_STYLE.KANBAN && table.data) {
    const slugs = resolveKanbanListFieldSlugs(table.data.fields)
    if (slugs.length > 0) fields = slugs.join(',')
  }
  const rowsSearch = {
    ...apiSearch,
    page,
    perPage,
    ...(fields && { fields }),
    // Switching views refetches: the forum needs the populated data.
    viewStyle: tableStyle ?? TABLE_STYLE.LIST,
  }
  // Only after the table and the setting: the rows key comes from the style and the
  // `PAGINATION_PER_PAGE`. The loader already waits for both for a signed-in user,
  // but leaves early for the anonymous visitor, and then the query fired with both
  // `undefined` and again on each arrival -- up to three equal requests, and on
  // kanban the first paginated one. Disabled, the query stays `pending`, so the
  // skeleton stays on screen. Waits for the table to *resolve*, not to succeed: with the
  // table private for the anonymous user it is the rows error that draws the notice.
  const rows = useQuery({
    ...rowsQueryOptions(slug, rowsSearch),
    enabled: Boolean(slug) && !table.isPending && !setting.isPending,
  })
  const permission = useTablePermission(table.data)

  // Resets the bulk selection when switching table, page, view or trash.
  const selectionResetKey = `${slug}:${search.page}:${search.perPage}:${search.trashed ?? false}:${tableStyle ?? ''}`

  // CSV export/import mirrors the backend (decision #63): its own action **and**
  // the row one (EXPORT_ROW_CSV + VIEW_ROW; IMPORT_ROW_CSV + CREATE_ROW). The
  // intersection with the group is evaluated by `useTablePermission`.
  const canExportCsv =
    permission.can('EXPORT_ROW_CSV') && permission.can('VIEW_ROW')
  const canImportCsv =
    permission.can('IMPORT_ROW_CSV') && permission.can('CREATE_ROW')
  const chat = useTableChat()
  const exportCsv = useTableRowsExportCsvMutation(CSV_EXPORT_FEEDBACK)
  const importCsvDialog = useMenuDialog(createDialogHandle)

  // Batch upload: only exists with an attachment field and a text field on the table --
  // it is what the card asks for -- and with permission to create records (the
  // CSV action does not gate it).
  const canFileBatch =
    permission.can('CREATE_ROW') && acceptsFileBatch(table.data)
  // Opens the modal **without a trigger**, which is the only path that works here: the
  // Base UI `DialogTrigger` only gets `onClick` on a render after the one that
  // mounts it, and the `key` below ensures it just mounted every time. The whole
  // why is in `createDialogHandle`, in `lib/dialog-handle.ts`.
  //
  // `useState` with a lazy initializer, not module scope: on SSR a
  // module handle would be a single store shared across requests.
  // The request `nonce` remounts the modal content on every drop.
  const fileBatch = useRequestedTarget<Array<File>, DialogHandle>(
    createDialogHandle,
  )
  const fileBatchInputRef = React.useRef<HTMLInputElement | null>(null)
  // `depth` counts `dragenter`/`dragleave`, which fire **per descendant** --
  // turning off on the first `dragleave` would make the overlay flicker over the grid.
  const [dragDepth, setDragDepth] = React.useState(0)

  function handleDragEnter(event: React.DragEvent<HTMLDivElement>): void {
    if (!isFileDrag(event.dataTransfer)) return
    // The counter always goes up; whoever decides whether to paint the overlay is `canFileBatch`
    // at render time. Counting only when available left `dragDepth`
    // out of sync with the `dragleave`s, which have no way of knowing that.
    setDragDepth((depth) => depth + 1)
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>): void {
    if (!isFileDrag(event.dataTransfer)) return

    // **Blocks even with the feature unavailable**, on purpose. Without
    // `preventDefault` the browser takes over the drag and **opens or downloads the
    // file**: on a table without an attachment field, dropping a `.zip` looked like the
    // page had swallowed the file, when actually the browser had
    // taken it away. With the block, the `drop` gets here and does nothing — which is
    // what "unavailable" should look like.
    event.preventDefault()
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>): void {
    // Guarded like `dragenter`: without the symmetry, an internal drag that
    // crossed the body during a file drag dropped the counter and
    // erased the overlay mid-gesture.
    if (!isFileDrag(event.dataTransfer)) return
    setDragDepth((depth) => Math.max(0, depth - 1))
  }

  /**
   * What the drag and the file picker have in common: checking the caps and
   * opening the modal. The transport is the only difference between them.
   */
  function acceptFiles(files: Array<File>): void {
    // The three toasts share the `id`: repeating swaps the message instead of
    // stacking another one.
    if (files.length === 0) {
      toast.error(m.tables_table_view_no_usable_file(), {
        id: DROP_TOAST_ID,
        description: m.tables_table_view_folder_looks_empty_only_has(),
      })
      return
    }

    if (files.length > ROW_FILE_BATCH_MAX_FILES) {
      toast.error(m.tables_table_view_too_many_files(), {
        id: DROP_TOAST_ID,
        description: m.tables_table_view_limit_files_time({
          ROW_FILE_BATCH_MAX_FILES,
        }),
      })
      return
    }

    const bytes = files.reduce((total, file) => total + file.size, 0)
    if (bytes > ROW_FILE_BATCH_MAX_SIZE) {
      toast.error(m.tables_table_view_files_too_large(), {
        id: DROP_TOAST_ID,
        // Formatted from the constant: fixed text would lie the day it changed.
        description: m.tables_table_view_limit_time({
          value: formatFileSize(ROW_FILE_BATCH_MAX_SIZE),
        }),
      })
      return
    }

    fileBatch.request(files)
  }

  /**
   * The `drop` body, separate because it is asynchronous. `readDroppedFiles` collects
   * the entries **synchronously** in its own prologue -- the
   * `dataTransfer.items` is emptied as soon as the event handler returns.
   */
  async function processDroppedFiles(transfer: DataTransfer): Promise<void> {
    // The cap goes **into** the scan: dropping the home folder or a
    // `node_modules` froze the tab for minutes before rejecting. It returns
    // `limit + 1`, which is what tells "at the limit" from "over it".
    acceptFiles(await readDroppedFiles(transfer, ROW_FILE_BATCH_MAX_FILES))
  }

  /**
   * The **picker** path, for whoever will not guess they can drag.
   *
   * No folder picker on purpose: `webkitdirectory` swaps the whole picker
   * for a folders one, and does not coexist with picking loose files. A folder
   * is still the drag path.
   */
  function handlePickedFiles(event: React.ChangeEvent<HTMLInputElement>): void {
    acceptFiles(Array.from(event.target.files ?? []))
    // Without this, picking the same file twice in a row does not fire
    // `change` the second time.
    event.target.value = ''
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    setDragDepth(0)
    if (!canFileBatch) return
    if (!isFileDrag(event.dataTransfer)) return

    event.preventDefault()

    void processDroppedFiles(event.dataTransfer)
  }

  function exportRows(): void {
    // The filters by field slug, already checked, that the export passes on to the
    // API.
    exportCsv.mutate({ slug, ...apiSearch })
  }

  // Each CSV menu option only exists with its permission.
  let onImportCsv: (() => void) | undefined
  if (canImportCsv) onImportCsv = importCsvDialog.open
  let onExportCsv: (() => void) | undefined
  if (canExportCsv) onExportCsv = exportRows

  const router = useRouter()

  const { isFieldVisible } = useFieldVisibility()

  function computeFilterFields(): Array<WorkspaceFieldShowResponse> {
    // `showInFilter` alone is not enough: fields hidden from the user (e.g. the
    // visibility field created by row-access) showed in the sidebar with all their
    // values, exposing the secrecy taxonomy and allowing enumeration by level.
    //
    // The gate is "the user sees the field in some context", not "the field shows
    // on the listing": requiring only `list` killed the filter of a field the table removes
    // from the columns on purpose (the typical case is USER — "Membros" off the list,
    // but filterable). The row-access field is NOBODY on all three, so it stays
    // out of the sidebar.
    // On the Documents layout the folders field is the "Pastas" tab, not one
    // more filter.
    let folderFieldId: string | undefined
    if (table.data?.style === TABLE_STYLE.FILES)
      folderFieldId = filesFields(table.data).folderField?._id
    const filtered = (table.data?.fields ?? []).filter(
      (f) =>
        f._id !== folderFieldId &&
        f.showInFilter &&
        !f.trashed &&
        (isFieldVisible(f, 'list') ||
          isFieldVisible(f, 'form') ||
          isFieldVisible(f, 'detail')),
    )
    const order = table.data?.fieldOrderFilter ?? []
    if (order.length === 0) return filtered
    return [...filtered].sort(headerSorter(order))
    // `isFieldVisible` goes into the deps: it only resolves group and capability after
    // `/user-group` answers, and without the dep the memo froze the result of the
    // first render — a field with a group binding never came back to the bar.
  }
  const filterFields = computeFilterFields()

  let folders: React.ReactNode
  // The open folder: the files dropped on the listing are born inside it.
  let batchFolder: FileBatchFolder | null = null
  if (table.data?.style === TABLE_STYLE.FILES) {
    folders = <FilesFolderPanel table={table.data} />
    batchFolder = openFolderOf(table.data, search)
  }

  return (
    <RowSelectionProvider resetKey={selectionResetKey}>
      <ListShell
        data-testid="table-detail-page"
        fields={filterFields}
        search={search}
        table={table.data}
        folders={folders}
        // The views without pagination are the ones that draw within the screen height.
        mobilePageScroll={!shouldDisablePagination}
      >
        {/* `sm:flex-wrap`: when title and actions do not fit side by side, the
            actions go down whole to the next line, instead of squeezing the
            title (which truncated at ~880px) and breaking the buttons into 3 lines. */}
        <ListShellHeader className="sm:flex-wrap">
          <div className="inline-flex max-w-full min-w-0 items-center gap-2">
            {isAuthenticated && (
              <Link
                to="/tables"
                replace
                className={cn(
                  buttonVariants({
                    variant: 'ghost',
                    size: 'icon-sm',
                    className: 'shrink-0',
                  }),
                )}
                data-slot="button"
                aria-label={m.tables_table_view_back_tables()}
              >
                <ArrowLeftIcon />
              </Link>
            )}

            {table.status === 'pending' && <Skeleton className="h-8 w-40" />}

            {table.status === 'success' && (
              <ListShellHeading className="min-w-0 break-words">
                {table.data.name}
              </ListShellHeading>
            )}

            <Button
              variant="outline"
              size="icon-sm"
              className="shrink-0 shadow-none"
              aria-label={m.common_share()}
              onClick={() => {
                // Shares only the clean table URL, without query params
                // (perPage, filters, sorting); the default pagination comes from the Setting.
                void copyTableLink(slug, m.tables_link_copied_description())
              }}
            >
              <ShareNetworkIcon />
            </Button>
          </div>

          <ListShellActions
            className="sm:ml-auto"
            // Below `sm` only Filtros and + Registro stay on the line; the rest
            // opens through "Mais".
            more={
              <>
                {permission.canPurgeRow && search.trashed && (
                  <RowEmptyTrashDialog
                    slug={slug}
                    disabled={rows.data?.meta.total === 0}
                  />
                )}
                {/* REMOVE_ROW too: the permanent deletion and "Esvaziar" live in the
                trash, and without the button it was only reachable by URL. */}
                {(permission.can('UPDATE_ROW') ||
                  permission.can('REMOVE_ROW')) && <TrashButton />}

                <TableStyleViewDropdown slug={slug} />
                {(canExportCsv || canImportCsv) && (
                  // Each option with its permission: the menu is the only path to the
                  // import, and mounted only with VIEW_ROW it took the import away from whoever only
                  // has CREATE_ROW.
                  <CsvDropdown
                    testId="table-rows-csv"
                    exportPending={exportCsv.isPending}
                    onImport={onImportCsv}
                    onExport={onExportCsv}
                  />
                )}
                {canImportCsv && (
                  <ImportCsvDialog
                    opener={importCsvDialog}
                    slug={slug}
                  />
                )}
                {canFileBatch && (
                  <>
                    {/* `hidden` on an `input type="file"` is the universal pattern and
                    what the kit own `file-upload` does -- it is not the "hidden
                    button" the dialog-pattern forbids, which is about a dialog
                    trigger. */}
                    <input
                      ref={fileBatchInputRef}
                      type="file"
                      multiple
                      hidden
                      onChange={handlePickedFiles}
                      data-testid="file-batch-input"
                    />
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => fileBatchInputRef.current?.click()}
                            data-testid="file-batch-trigger"
                            aria-label={m.tables_table_view_files()}
                          >
                            <FilePlusIcon data-icon="inline-start" />
                            <span className="hidden sm:inline">
                              {m.tables_table_view_files()}
                            </span>
                          </Button>
                        }
                      />
                      <TooltipContent>
                        {m.tables_table_view_one_record_per_file_also()}
                      </TooltipContent>
                    </Tooltip>
                  </>
                )}
                <TableConfigurationDropdown tableSlug={slug} />
                {chat.enabled && (
                  <ChatTrigger
                    onClick={() => chat.onOpenChange(!chat.open)}
                    isOpen={chat.open}
                  />
                )}

                <ExtensionSlot
                  id="table.actions"
                  context={{ table: table.data, slug }}
                />
              </>
            }
          >
            <ListShellFilterTrigger />
            {/* Google Drive: another way to insert a record (files of the Drive as rows).
                It hides itself while the integration is off in the settings. */}
            {table.data &&
              permission.can('CREATE_ROW') &&
              tableStyle !== TABLE_STYLE.CALENDAR &&
              hasFillableFields(table.data) && (
                <GoogleDriveInsertMenu
                  slug={slug}
                  table={table.data}
                  canMap={permission.can('UPDATE_TABLE')}
                />
              )}
            {/* On the calendar the create action is the view own "Novo agendamento"
                (it already opens with the time): two create buttons were confusing. */}
            {permission.can('CREATE_ROW') &&
              tableStyle !== TABLE_STYLE.CALENDAR &&
              hasFillableFields(table.data) && (
                // A denied list (survey: create is public, view is not) does not prevent
                // creating: the button only waits for the load.
                <Link
                  to="/tables/$slug/row/new"
                  params={{ slug }}
                  className={cn(
                    buttonVariants({
                      size: 'sm',
                      className: 'disabled:cursor-not-allowed shadow-none',
                    }),
                  )}
                  data-slot="button"
                  disabled={rows.status === 'pending'}
                >
                  <PlusIcon data-icon="inline-start" />
                  <span>{m.tables_table_view_record()}</span>
                </Link>
              )}
          </ListShellActions>
        </ListShellHeader>

        <ListShellBody
          // In `contentProps`, not on the root: spread there, the drop target
          // would cover the filters bar and the `ChatSidebar`, which the overlay does not
          // cover -- dropping a file over the chat opened the modal without any
          // visual feedback.
          contentProps={{
            onDragEnter: handleDragEnter,
            onDragOver: handleDragOver,
            onDragLeave: handleDragLeave,
            onDrop: handleDrop,
          }}
          overlay={
            canFileBatch &&
            dragDepth > 0 && (
              /* `pointer-events-none` is required: with pointer events
                 on it would kill the dnd-kit `PointerSensor` that reorders
                 columns, the kanban, the gantt, and the `ExtensionSlot
                 id="table.row.actions"` living inside each row -- that
                 is, the "Copiar link" and "Registrar IP" plugins would stop
                 opening. */
              <Empty className="pointer-events-none absolute inset-2 z-overlay rounded-lg border-2 border-primary bg-background/85">
                <EmptyHeader>
                  <EmptyMedia className="text-primary">
                    <FilePlusIcon className="size-8" />
                  </EmptyMedia>
                  <EmptyTitle>
                    {m.tables_table_view_drop_create_records()}
                  </EmptyTitle>
                  <EmptyDescription>
                    {m.tables_table_view_one_record_per_file_folders()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )
          }
          aside={
            chat.enabled && (
              <ChatSidebar
                open={chat.open}
                onOpenChange={chat.onOpenChange}
              />
            )
          }
        >
          {table.status === 'pending' && <TableSkeleton />}
          {table.status === 'success' && rows.status === 'pending' && (
            <RowsViewSkeleton style={table.data.style} />
          )}

          {rows.status === 'error' && (
            <RowsLoadError
              error={rows.error}
              table={table.data}
              isAuthenticated={isAuthenticated}
              refetch={rows.refetch}
            />
          )}

          {table.status === 'success' && rows.status === 'success' && (
            <RowsView
              tableSlug={slug}
              table={table.data}
              data={rows.data.data}
              listParams={rowsSearch}
            />
          )}

          <RowBulkActionsBar
            slug={slug}
            table={table.data}
            isTrashView={search.trashed === true}
          />
        </ListShellBody>

        {!shouldDisablePagination && (
          <ListShellFooter
            meta={rows.data?.meta ?? MetaDefault}
            page={search.page}
            perPage={search.perPage}
            onPageChange={(newPage) => {
              void router.navigate({
                to: '.',
                search: (prev) => ({ ...prev, page: String(newPage) }),
              })
            }}
            onPerPageChange={(newPerPage) => {
              void router.navigate({
                to: '.',
                search: (prev) => ({
                  ...prev,
                  perPage: String(newPerPage),
                  page: String(1),
                }),
              })
            }}
          />
        )}
      </ListShell>

      {/* Sibling of `ListShell`, never inside a `DropdownMenuContent`, which
          unmounts the content on close. The `key` remounts the content on every
          new drag, and it is what makes it reinitialize by itself. */}
      {canFileBatch && table.data && (
        <FileBatchDialog
          key={fileBatch.target?.nonce ?? 0}
          handle={fileBatch.handle}
          slug={slug}
          table={table.data}
          files={fileBatch.target?.item ?? []}
          folder={batchFolder}
        />
      )}
    </RowSelectionProvider>
  )
}

type RowsViewSkeletonProps = {
  readonly style: ValueOf<typeof TABLE_STYLE>
}

function RowsViewSkeleton({ style }: RowsViewSkeletonProps): React.JSX.Element {
  const SkeletonComponent = VIEW_MAP[style].skeleton
  return <SkeletonComponent />
}

type RowsViewProps = {
  readonly tableSlug: string
  readonly table: WorkspaceTableShowResponse
  readonly data: Array<WorkspaceRowShowResponse>
  readonly listParams: RowRawFilters
}

function RowsView({
  tableSlug,
  table,
  data,
  listParams,
}: RowsViewProps): React.JSX.Element {
  const { view: ViewComponent, skeleton: SkeletonComponent } =
    VIEW_MAP[table.style]
  return (
    <React.Suspense fallback={<SkeletonComponent />}>
      <ViewComponent
        headers={table.fields}
        order={table.fieldOrderList ?? []}
        data={data}
        layoutFields={table.layoutFields}
        tableSlug={tableSlug}
        table={table}
        listParams={listParams}
      />
    </React.Suspense>
  )
}

type RowsLoadErrorProps = {
  readonly error: unknown
  readonly table: WorkspaceTableShowResponse | undefined
  readonly isAuthenticated: boolean
  readonly refetch: () => unknown
}

/** The access denied text, from the most general to the most specific. */
function accessDeniedMessage(
  cause: string | undefined,
  status: number,
  table: WorkspaceTableShowResponse | undefined,
): string {
  // Survey (create is public, view is not): the backend denies the list with the common
  // 401/403, and the right message is the form one.
  if (
    cause === 'FORM_VIEW_RESTRICTED' ||
    table?.permissions?.CREATE_ROW?.kind === PERMISSION_TARGET.PUBLIC
  ) {
    return m.tables_gate_form_owner_only()
  }
  // The backend does not emit `TABLE_PRIVATE`: to the visitor, a table that is not
  // public answers 401.
  if (cause === 'TABLE_PRIVATE' || status === HTTPStatus.UNAUTHORIZED) {
    return m.tables_gate_private()
  }
  return m.tables_gate_no_permission()
}

function RowsLoadError({
  error,
  table,
  isAuthenticated,
  refetch,
}: RowsLoadErrorProps): React.JSX.Element {
  // `Register.defaultError` already types the error as `HTTPError`; the `instanceof`
  // covers the throw that did not come from `request()`.
  const apiError = HTTPError.from(error)
  const cause = apiError?.code
  const status = apiError?.status ?? 0

  // A permission error has no refetch button.
  if (
    cause === 'TABLE_PRIVATE' ||
    cause === 'FORM_VIEW_RESTRICTED' ||
    status === HTTPStatus.FORBIDDEN ||
    status === HTTPStatus.UNAUTHORIZED
  ) {
    return (
      <RestrictedEmpty
        title={m.common_access_denied()}
        description={accessDeniedMessage(cause, status, table)}
        isAuthenticated={isAuthenticated}
      />
    )
  }

  return (
    <LoadError
      message={m.tables_table_view_there_error_fetching_table_records()}
      refetch={refetch}
    />
  )
}

type RowEmptyTrashDialogProps = {
  readonly slug: string
  /** Empty trash: the button stays disabled, there is nothing to delete. */
  readonly disabled?: boolean
}

export function RowEmptyTrashDialog({
  slug,
  disabled = false,
}: RowEmptyTrashDialogProps): React.JSX.Element {
  const emptyTrash = useTableRowsEmptyTrashMutation(
    writeFeedback(
      queryKeys.rows.all(slug),
      (result) => [
        m.feedback_table_view_trash_emptied(),
        m.tables_table_view_records_permanently_deleted({
          count: result.deleted,
        }),
      ],
      m.feedback_table_view_error_emptying_trash(),
    ),
  )

  return (
    <EmptyTrashDialog
      title={m.tables_table_view_empty_trash()}
      testId="empty-trash-rows-dialog"
      disabled={disabled}
      isPending={emptyTrash.isPending}
      onConfirm={(close) => {
        emptyTrash.mutate({ slug }, { onSuccess: close })
      }}
    >
      {m.tables_table_view_action_irreversible_all_records_trash()}
    </EmptyTrashDialog>
  )
}
