import { FIELD_TYPE } from '#/lib/entity'
import { dynamicFilters } from '#/lib/list-search'
import { readStorages, readText } from '#/lib/row-read'
import { pickLabelField, resolveLayoutField } from '#/lib/table'
import { CATEGORY_FILTER, CategoryTree, RowValues } from '@lowcodejs/shared'
import type {
  Category,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/**
 * The rules of the Documents layout (FILES style) shared by its folder panel,
 * its listing and its dialogs: which fields it reads, which folder is open in
 * the URL and what kind of file an item holds. "Sem classificação" is a
 * filter, not a node (decision #61).
 */

/** The `dataTransfer` type of a drag of listing items onto a folder. */
export const FILES_ROW_DRAG_TYPE = 'application/x-lowcodejs-row-ids'

/** The `dataTransfer` type of a folder drag (move in the tree). */
export const FILES_FOLDER_DRAG_TYPE = 'application/x-lowcodejs-folder-id'

/** The open folder lists what is in its subfolders too. */
export function subfoldersKey(folderSlug: string): string {
  return `${folderSlug}-subfolders`
}

export type FilesFields = {
  /** The CATEGORY of the folders. */
  readonly folderField: WorkspaceFieldShowResponse | undefined
  /** The FILE of each item. */
  readonly fileField: WorkspaceFieldShowResponse | undefined
  /** The text that names the item. */
  readonly titleSlug: string
}

/** The fields the Documents layout reads, by the layout roles or by type. */
export function filesFields(table: WorkspaceTableShowResponse): FilesFields {
  const fields = table.fields.filter((field) => !field.trashed)
  return {
    folderField: resolveLayoutField(
      fields,
      table.layoutFields,
      'category',
      FIELD_TYPE.CATEGORY,
    ),
    fileField: resolveLayoutField(
      fields,
      table.layoutFields,
      'cover',
      FIELD_TYPE.FILE,
    ),
    titleSlug: pickLabelField(table).slug,
  }
}

/** The first file of the item, when the field came populated. */
export function rowStorage(
  row: WorkspaceRowShowResponse,
  fileField: WorkspaceFieldShowResponse | undefined,
): WorkspaceFileShowResponse | null {
  if (!fileField) return null
  return readStorages(row[fileField.slug])[0] ?? null
}

/** The item's folder ids, always as a list (a single CATEGORY stores one id). */
export function rowFolderIds(
  row: WorkspaceRowShowResponse,
  folderField: WorkspaceFieldShowResponse,
): Array<string> {
  const value = row[folderField.slug]
  if (Array.isArray(value)) return value.flatMap((item) => readText(item) ?? [])
  const single = readText(value)
  if (!single) return []
  return [single]
}

export type FileKind =
  'pdf' | 'image' | 'video' | 'audio' | 'sheet' | 'doc' | 'archive' | 'other'

const KIND_BY_MIME_PREFIX = [
  ['application/pdf', 'pdf'],
  ['image/', 'image'],
  ['video/', 'video'],
  ['audio/', 'audio'],
  ['text/csv', 'sheet'],
  ['application/vnd.ms-excel', 'sheet'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml', 'sheet'],
  ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml', 'doc'],
  ['text/', 'doc'],
  ['application/zip', 'archive'],
  ['application/x-7z', 'archive'],
  ['application/x-rar', 'archive'],
] as const satisfies ReadonlyArray<readonly [string, FileKind]>

/** The kind of the file, for the icon and for the preview. */
export function fileKind(mimetype: string | null | undefined): FileKind {
  if (!mimetype) return 'other'
  const match = KIND_BY_MIME_PREFIX.find(([prefix]) =>
    mimetype.startsWith(prefix),
  )
  return match?.[1] ?? 'other'
}

/** The kinds the browser draws by itself, without downloading. */
export function canPreview(kind: FileKind): boolean {
  return (
    kind === 'pdf' || kind === 'image' || kind === 'video' || kind === 'audio'
  )
}

/** The node `id`, wherever it is in the tree. */
export function findFolder(
  nodes: ReadonlyArray<Category>,
  id: string,
): Category | null {
  return CategoryTree.find(nodes, (node) => node.id === id)
}

/** `true` when `candidateId` is the node itself or lies below it. */
export function isInsideFolder(
  nodes: ReadonlyArray<Category>,
  folderId: string,
  candidateId: string,
): boolean {
  const folder = findFolder(nodes, folderId)
  if (!folder) return false
  return CategoryTree.ids([folder]).includes(candidateId)
}

/** What the URL says is open: a folder, "Sem classificação" or everything (`null`). */
export function selectedFolder(
  searchParams: Readonly<Record<string, unknown>>,
  folderSlug: string,
): string | null {
  return RowValues.nonEmptyText(searchParams[folderSlug])
}

/**
 * The keys of the search and of the "Filtros" tab in the URL: every dynamic
 * key but the two of the folder.
 */
export function filterKeysOf(
  searchParams: Readonly<Record<string, unknown>>,
  folderSlug: string,
): Array<string> {
  return Object.keys(dynamicFilters({ ...searchParams })).filter(
    (key) => key !== folderSlug && key !== subfoldersKey(folderSlug),
  )
}

/**
 * `true` while a search or a filter is on: the listing then spans every
 * folder (the folder in the URL is ignored), so the file is found without
 * knowing where it is.
 */
export function isSearchingFiles(
  table: WorkspaceTableShowResponse,
  searchParams: Readonly<Record<string, unknown>>,
): boolean {
  const { folderField } = filesFields(table)
  if (!folderField) return false
  return filterKeysOf(searchParams, folderField.slug).length > 0
}

/** The filters the API gets: without the folder ones while searching. */
export function spanAllFolders(
  table: WorkspaceTableShowResponse,
  searchParams: Readonly<Record<string, unknown>>,
  filters: Readonly<Record<string, string>>,
): Record<string, string> {
  const { folderField } = filesFields(table)
  if (!folderField || !isSearchingFiles(table, searchParams))
    return { ...filters }
  const next = { ...filters }
  delete next[folderField.slug]
  delete next[subfoldersKey(folderField.slug)]
  return next
}

/**
 * The folder open in the URL (`?<pastas>=<id>`), with its label; `null` on
 * "Todos os arquivos", on "Sem classificação", while a search or a filter is
 * on, or with the folder out of the tree.
 */
export function openFolderOf(
  table: WorkspaceTableShowResponse,
  searchParams: Readonly<Record<string, unknown>>,
): { fieldId: string; id: string; label: string } | null {
  const { folderField } = filesFields(table)
  if (!folderField) return null
  if (isSearchingFiles(table, searchParams)) return null
  const id = selectedFolder(searchParams, folderField.slug)
  if (!id || id === CATEGORY_FILTER.NONE) return null
  const folder = findFolder(folderField.category, id)
  if (!folder) return null
  return { fieldId: folderField._id, id, label: folder.label }
}
