import { useQueryClient } from '@tanstack/react-query'
import type {
  InvalidateOptions,
  InvalidateQueryFilters,
  QueryClient,
} from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'

/**
 * Resource written by a mutation → the parameters that name which instance.
 * An empty tuple is a whole family; the others scope the refresh to one table,
 * row, workspace or log so a write does not refetch every other one.
 */
type DependentParams = {
  readonly tables: readonly []
  readonly menus: readonly []
  readonly bpm: readonly []
  readonly extensions: readonly []
  readonly notifications: readonly []
  readonly passwords: readonly []
  readonly passwordChannels: readonly []
  readonly profile: readonly []
  readonly settings: readonly []
  readonly accounts: readonly []
  readonly relationships: readonly []
  readonly tableLists: readonly []
  readonly workspaceLists: readonly []
  readonly storageMigration: readonly []
  readonly setup: readonly []
  readonly docTranscriptionConfig: readonly []
  readonly installationImportConnections: readonly []
  readonly cascadeDropdown: readonly []
  readonly conditionalFields: readonly []
  readonly table: readonly [tableSlug: string]
  readonly tableFields: readonly [tableSlug: string]
  readonly tableAiAccess: readonly [tableSlug: string]
  readonly rows: readonly [tableSlug: string]
  readonly rowLists: readonly [tableSlug: string]
  readonly row: readonly [tableSlug: string, rowId: string]
  readonly forumMentions: readonly [tableSlug: string]
  readonly groupRows: readonly [
    tableSlug: string,
    rowId: string,
    groupSlug: string,
  ]
  readonly errorLog: readonly [errorLogId: string]
  readonly workspaceMembers: readonly [workspaceId: string]
}

export type InvalidatedResource = keyof DependentParams

/** `['tables']`, `['rows', slug]`, `['row', slug, rowId]`… */
export type InvalidationTarget<
  TResource extends InvalidatedResource = InvalidatedResource,
> = { [P in TResource]: readonly [P, ...DependentParams[P]] }[TResource]

type Dependents = ReadonlyArray<InvalidateQueryFilters>

/**
 * Resource → the query filters that depend on it.
 *
 * `rows`, `fields` and the group keys live under `tables.all`, so a structural
 * write on a table refreshes everything the table holds in one prefix
 * (`_query-keys.ts`).
 */
export const DEPENDENTS: {
  readonly [TKey in InvalidatedResource]: (
    ...params: DependentParams[TKey]
  ) => Dependents
} = {
  tables: () => [{ queryKey: queryKeys.tables.all }],
  menus: () => [{ queryKey: queryKeys.menus.all }],
  bpm: () => [{ queryKey: queryKeys.bpm.all }],
  extensions: () => [{ queryKey: queryKeys.extensions.all }],
  notifications: () => [{ queryKey: queryKeys.notifications.all }],
  passwords: () => [{ queryKey: queryKeys.passwords.all }],
  // Only the channel list: the entries live under its key, and the prefix
  // would refetch the entries of a channel that was just deleted (404).
  passwordChannels: () => [
    { queryKey: queryKeys.passwords.channels(), exact: true },
  ],
  profile: () => [{ queryKey: queryKeys.profile.all }],
  settings: () => [{ queryKey: queryKeys.settings.all }],
  accounts: () => [{ queryKey: queryKeys.authentication.accounts() }],
  relationships: () => [{ queryKey: queryKeys.relationships.all }],
  tableLists: () => [{ queryKey: queryKeys.tables.lists() }],
  workspaceLists: () => [{ queryKey: queryKeys.workspaces.lists() }],
  storageMigration: () => [{ queryKey: queryKeys.storageMigration.all }],
  setup: () => [{ queryKey: queryKeys.setup.status() }],
  docTranscriptionConfig: () => [
    { queryKey: queryKeys.docTranscription.config() },
  ],
  installationImportConnections: () => [
    { queryKey: queryKeys.installationImport.connections() },
  ],
  cascadeDropdown: () => [{ queryKey: queryKeys.cascadeDropdown.all }],
  // The same write changes the raw rule the editor reads and the compiled one
  // the form consumes, so the whole family goes.
  conditionalFields: () => [{ queryKey: queryKeys.conditionalFields.all }],
  table: (tableSlug) => [{ queryKey: queryKeys.tables.detail(tableSlug) }],
  // A new field changes the table detail (a relationship also creates the
  // mirror on the other table) and everything stored under this table.
  tableFields: (tableSlug) => [
    { queryKey: queryKeys.tables.details() },
    { queryKey: [...queryKeys.tables.all, tableSlug] },
  ],
  tableAiAccess: (tableSlug) => [
    { queryKey: queryKeys.tables.aiAccess(tableSlug) },
  ],
  rows: (tableSlug) => [{ queryKey: queryKeys.rows.all(tableSlug) }],
  rowLists: (tableSlug) => [{ queryKey: queryKeys.rows.lists(tableSlug) }],
  row: (tableSlug, rowId) => [
    { queryKey: queryKeys.rows.detail(tableSlug, rowId) },
  ],
  forumMentions: (tableSlug) => [
    { queryKey: queryKeys.rows.forumUnreadMentions(tableSlug) },
  ],
  // An item of a group changes the group list and the parent row.
  groupRows: (tableSlug, rowId, groupSlug) => [
    { queryKey: queryKeys.groupRows.lists(tableSlug, rowId, groupSlug) },
    { queryKey: queryKeys.rows.detail(tableSlug, rowId) },
  ],
  errorLog: (errorLogId) => [
    { queryKey: queryKeys.errorLogs.lists() },
    { queryKey: queryKeys.errorLogs.allStats() },
    { queryKey: queryKeys.errorLogs.detail(errorLogId) },
  ],
  workspaceMembers: (workspaceId) => [
    { queryKey: queryKeys.workspaces.members(workspaceId) },
  ],
}

/** The filters of one target, with its parameters bound to its resource. */
function dependentsOf<TResource extends InvalidatedResource>(
  target: InvalidationTarget<TResource>,
): Dependents {
  const [resource, ...params] = target
  const resolve: (...args: DependentParams[TResource]) => Dependents =
    DEPENDENTS[resource]
  return resolve(...params)
}

/**
 * Invalidates every query that depends on `targets`, in parallel.
 *
 * Returns the promise so a mutation `onSuccess` can return it: `isPending`
 * then covers the refetch and the button is not released over a stale list.
 * `options` is passed through, e.g. `cancelRefetch: false` to reuse a GET
 * already in flight instead of cancelling and repeating it.
 */
export async function invalidateResources(
  client: QueryClient,
  targets: ReadonlyArray<InvalidationTarget>,
  options?: InvalidateOptions,
): Promise<void> {
  const filters = targets.flatMap((target) => [...dependentsOf(target)])
  await Promise.all(
    filters.map((filter) => client.invalidateQueries(filter, options)),
  )
}

/** `invalidateResources` bound to the query client in context. */
export function useInvalidate(): (
  targets: ReadonlyArray<InvalidationTarget>,
) => Promise<void> {
  const client = useQueryClient()
  return (targets) => invalidateResources(client, targets)
}
