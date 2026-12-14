/*
 * Central registry of query keys (`_standards/frontend.md` §2.1): one
 * section per module (`queryKeys.<module>.<resource>`), never a literal array
 * written in two files. Invalidation crosses modules (the mutation of one resource
 * invalidates another's list), and a single import finds any key.
 *
 * A literal key written in a screen is the defect this registry exists to
 * prevent: `invalidateQueries` by prefix only works if both ends
 * build the same array.
 */
import type { RowRawFilters } from '@lowcodejs/shared'

export const queryKeys = {
  authentication: {
    all: ['authentication'] as const,
    accounts: () => [...queryKeys.authentication.all, 'accounts'] as const,
  },
  tables: {
    all: ['tables'] as const,
    lists: () => [...queryKeys.tables.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.tables.lists(), params] as const,
    infinite: (params: RowRawFilters) =>
      [...queryKeys.tables.all, 'infinite', params] as const,
    details: () => [...queryKeys.tables.all, 'detail'] as const,
    detail: (slug: string) => [...queryKeys.tables.details(), slug] as const,
    /**
     * File import session. It sits under `tables.all` because the end of the
     * import creates a table; invalidating the prefix already brings the list down.
     */
    fileImport: (importId: string) =>
      [...queryKeys.tables.all, 'file-import', importId] as const,
    /**
     * The board AI agent credentials. Under `tables.all` because they only
     * exist in the context of a table: deleting the table brings the list down with it.
     */
    aiAccess: (slug: string) =>
      [...queryKeys.tables.all, slug, 'ai-access'] as const,
  },
  /**
   * `rows`, `fields`, `groupFields` and `groupRows` live UNDER the `tables`
   * prefix, and that is deliberate: invalidating `queryKeys.tables.all` brings down
   * the table and everything it contains at once, which is what every structural write
   * `onSuccess` wants. Spreading `tables.all` (and not the loose string)
   * makes the dependency visible and impossible to break without touching this.
   */
  rows: {
    all: (tableSlug: string) =>
      [...queryKeys.tables.all, tableSlug, 'rows'] as const,
    lists: (tableSlug: string) =>
      [...queryKeys.rows.all(tableSlug), 'list'] as const,
    list: (tableSlug: string, params: RowRawFilters) =>
      [...queryKeys.rows.lists(tableSlug), params] as const,
    details: (tableSlug: string) =>
      [...queryKeys.rows.all(tableSlug), 'detail'] as const,
    detail: (tableSlug: string, rowId: string) =>
      [...queryKeys.rows.details(tableSlug), rowId] as const,
    bySlug: (tableSlug: string, rowSlug: string) =>
      [...queryKeys.rows.all(tableSlug), 'by-slug', rowSlug] as const,
    forumUnreadMentions: (tableSlug: string) =>
      [...queryKeys.rows.all(tableSlug), 'forum-unread-mentions'] as const,
    /** Whom the card comment `@` may mention (reads the table and the card). */
    mentionCandidates: (
      tableSlug: string,
      rowId: string,
      params: { search?: string; page?: number; perPage?: number },
    ) =>
      [
        ...queryKeys.rows.detail(tableSlug, rowId),
        'mention-candidates',
        params,
      ] as const,
    /**
     * File batch session. It sits under `rows.all` because the end of the batch
     * creates records; invalidating `rows.lists` already brings the list down.
     */
    fileBatch: (tableSlug: string, batchId: string) =>
      [...queryKeys.rows.all(tableSlug), 'file-batch', batchId] as const,
    /** The ids the reader marked as favorites (Documents layout). */
    favorites: (tableSlug: string) =>
      [...queryKeys.rows.all(tableSlug), 'favorites'] as const,
    /** The audit of a row: the "Histórico de versões". */
    history: (tableSlug: string, rowId: string) =>
      [...queryKeys.rows.detail(tableSlug, rowId), 'history'] as const,
    /** The current file of a FILE field and the versions it replaced. */
    fileVersions: (tableSlug: string, rowId: string, fieldId: string) =>
      [...queryKeys.rows.detail(tableSlug, rowId), 'files', fieldId] as const,
    /** CSV import outcome, read by polling when the socket does not deliver. */
    csvImport: (tableSlug: string, jobId: string) =>
      [...queryKeys.rows.all(tableSlug), 'csv-import', jobId] as const,
  },
  relationships: {
    all: ['relationships'] as const,
    /**
     * The key of these two is the **request identity**, and nothing else: the same
     * target table with the same params = the same cache entry, even if the one that
     * asked was a different field.
     *
     * `fieldSlug` left the key. It does not travel over HTTP, so two relationship
     * fields pointing to the same target table created two cache entries and
     * fired two **identical** requests, which React Query had no way to
     * deduplicate, and the filter sidebar mounts one combobox per field.
     *
     * In exchange, the params that **actually** go in the request and were missing here
     * came in: without them `fieldSlug` was the only accidental discriminator, and
     * removing it alone would make different requests collide on the same key. That is
     * why the shape became an object, like `rows.list`: adding a param to the
     * request without remembering the key is no longer possible without touching the same type.
     */
    rows: (
      tableSlug: string,
      params: {
        search?: string
        page?: number
        perPage?: number
        excludeSelfId?: string
      },
    ) => [...queryKeys.relationships.all, tableSlug, params] as const,
    infinite: (
      tableSlug: string,
      params: {
        search?: string
        perPage?: number
        excludeLinked?: boolean
        relationshipId?: string
        excludeSide?: 'source' | 'target'
        excludeForRecordId?: string
        excludeSelfId?: string
      },
    ) =>
      [...queryKeys.relationships.all, 'infinite', tableSlug, params] as const,
    /**
     * `tableSlug` goes into the key because it goes into the request **path**.
     * Without it, two tables sharing a relationship definition
     * read each other's cache. It was the plugin's `exhaustive-deps` rule that
     * pointed it out.
     */
    links: (
      tableSlug: string,
      relationshipId: string,
      side: string,
      recordId: string,
    ) =>
      [
        ...queryKeys.relationships.all,
        'links',
        tableSlug,
        relationshipId,
        side,
        recordId,
      ] as const,
    linksPaginated: (
      tableSlug: string,
      relationshipId: string,
      side: string,
      recordId: string,
      params: RowRawFilters,
    ) =>
      [
        ...queryKeys.relationships.links(
          tableSlug,
          relationshipId,
          side,
          recordId,
        ),
        'paginated',
        params,
      ] as const,
  },
  fields: {
    all: (tableSlug: string) =>
      [...queryKeys.tables.all, tableSlug, 'fields'] as const,
    detail: (tableSlug: string, fieldId: string) =>
      [...queryKeys.fields.all(tableSlug), fieldId] as const,
  },
  // Metadata groups of the user (decision #44): the whole list, no pagination.
  userMetadataGroups: {
    all: ['user-metadata-groups'] as const,
    details: () => [...queryKeys.userMetadataGroups.all, 'detail'] as const,
    detail: (groupId: string) =>
      [...queryKeys.userMetadataGroups.details(), groupId] as const,
  },
  users: {
    all: ['users'] as const,
    lists: () => [...queryKeys.users.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.users.lists(), params] as const,
    infinite: (params: RowRawFilters) =>
      [...queryKeys.users.all, 'infinite', params] as const,
    details: () => [...queryKeys.users.all, 'detail'] as const,
    detail: (userId: string) => [...queryKeys.users.details(), userId] as const,
    // Under `users.all` on purpose: invalidating users brings the pickers down
    // with it, and a name changed on the admin screen shows up in the chip.
    lookup: (params: RowRawFilters) =>
      [...queryKeys.users.all, 'lookup', params] as const,
    lookupInfinite: (params: RowRawFilters) =>
      [...queryKeys.users.all, 'lookup', 'infinite', params] as const,
    lookupDetail: (userId: string) =>
      [...queryKeys.users.all, 'lookup', 'detail', userId] as const,
  },
  groups: {
    all: ['groups'] as const,
    lists: () => [...queryKeys.groups.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.groups.lists(), params] as const,
    details: () => [...queryKeys.groups.all, 'detail'] as const,
    detail: (groupId: string) =>
      [...queryKeys.groups.details(), groupId] as const,
  },
  menus: {
    all: ['menus'] as const,
    lists: () => [...queryKeys.menus.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.menus.lists(), params] as const,
    details: () => [...queryKeys.menus.all, 'detail'] as const,
    detail: (menuId: string) => [...queryKeys.menus.details(), menuId] as const,
  },
  profile: {
    all: ['profile'] as const,
  },
  pages: {
    all: ['pages'] as const,
    detail: (slug: string) => [...queryKeys.pages.all, slug] as const,
  },
  groupFields: {
    all: (tableSlug: string, groupSlug: string) =>
      [
        ...queryKeys.tables.all,
        tableSlug,
        'groups',
        groupSlug,
        'fields',
      ] as const,
    details: (tableSlug: string, groupSlug: string) =>
      [...queryKeys.groupFields.all(tableSlug, groupSlug), 'detail'] as const,
    detail: (tableSlug: string, groupSlug: string, fieldId: string) =>
      [
        ...queryKeys.groupFields.details(tableSlug, groupSlug),
        fieldId,
      ] as const,
  },
  groupRows: {
    all: (tableSlug: string, rowId: string, groupSlug: string) =>
      [
        ...queryKeys.tables.all,
        tableSlug,
        'rows',
        rowId,
        'groups',
        groupSlug,
      ] as const,
    lists: (tableSlug: string, rowId: string, groupSlug: string) =>
      [
        ...queryKeys.groupRows.all(tableSlug, rowId, groupSlug),
        'list',
      ] as const,
    paginated: (
      tableSlug: string,
      rowId: string,
      groupSlug: string,
      params: RowRawFilters,
    ) =>
      [
        ...queryKeys.groupRows.lists(tableSlug, rowId, groupSlug),
        'paginated',
        params,
      ] as const,
    details: (tableSlug: string, rowId: string, groupSlug: string) =>
      [
        ...queryKeys.groupRows.all(tableSlug, rowId, groupSlug),
        'detail',
      ] as const,
    detail: (
      tableSlug: string,
      rowId: string,
      groupSlug: string,
      itemId: string,
    ) =>
      [
        ...queryKeys.groupRows.details(tableSlug, rowId, groupSlug),
        itemId,
      ] as const,
  },
  permissions: {
    all: ['permissions'] as const,
  },
  settings: {
    all: ['settings'] as const,
  },
  templates: {
    all: ['templates'] as const,
  },
  storageMigration: {
    all: ['storage-migration'] as const,
    status: () => [...queryKeys.storageMigration.all, 'status'] as const,
  },
  setup: {
    all: ['setup'] as const,
    status: () => [...queryKeys.setup.all, 'status'] as const,
  },

  loggers: {
    all: ['loggers'] as const,
    lists: () => [...queryKeys.loggers.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.loggers.lists(), params] as const,
    details: () => [...queryKeys.loggers.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.loggers.details(), id] as const,
    stats: (params: RowRawFilters) =>
      [...queryKeys.loggers.all, 'stats', params] as const,
  },

  errorLogs: {
    all: ['error-logs'] as const,
    lists: () => [...queryKeys.errorLogs.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.errorLogs.lists(), params] as const,
    details: () => [...queryKeys.errorLogs.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.errorLogs.details(), id] as const,
    // Cards prefix: resolving/reopening changes the counts of every view.
    allStats: () => [...queryKeys.errorLogs.all, 'stats'] as const,
    stats: (params: RowRawFilters) =>
      [...queryKeys.errorLogs.allStats(), params] as const,
  },

  notifications: {
    all: ['notifications'] as const,
    paginated: (params: RowRawFilters) =>
      [...queryKeys.notifications.all, 'paginated', params] as const,
    unreadCount: () =>
      [...queryKeys.notifications.all, 'unread-count'] as const,
  },
  docTranscription: {
    all: ['doc-transcription'] as const,
    config: () => [...queryKeys.docTranscription.all, 'config'] as const,
  },
  extensions: {
    all: ['extensions'] as const,
    lists: () => [...queryKeys.extensions.all, 'list'] as const,
    list: () => [...queryKeys.extensions.lists()] as const,
    active: () => [...queryKeys.extensions.all, 'active'] as const,
    details: () => [...queryKeys.extensions.all, 'detail'] as const,
    detail: (extensionId: string) =>
      [...queryKeys.extensions.details(), extensionId] as const,
  },
  workspaces: {
    all: ['workspaces'] as const,
    lists: () => [...queryKeys.workspaces.all, 'list'] as const,
    list: (trashed = false) =>
      [...queryKeys.workspaces.lists(), { trashed }] as const,
    members: (workspaceId: string) =>
      [...queryKeys.workspaces.all, workspaceId, 'members'] as const,
    groups: (workspaceId: string) =>
      [...queryKeys.workspaces.all, workspaceId, 'groups'] as const,
  },

  /** `cascade-dropdown` plugin. Its own prefix: it is another surface. */
  cascadeDropdown: {
    all: ['cascade-dropdown'] as const,
    config: (tableSlug: string, fieldId: string) =>
      [...queryKeys.cascadeDropdown.all, 'config', tableSlug, fieldId] as const,
    parents: (
      sourceTableSlug: string,
      targetTableSlug: string,
      fieldId: string,
      term?: string,
    ) =>
      [
        ...queryKeys.cascadeDropdown.all,
        'parents',
        sourceTableSlug,
        targetTableSlug,
        fieldId,
        term,
      ] as const,
    /**
     * `perPage` goes into the key because it goes into each page's query string.
     * Without it, changing the page size reread the previous size's cache.
     */
    children: (
      sourceTableSlug: string,
      targetTableSlug: string,
      fieldId: string,
      parentValue: string,
      perPage: number,
      term?: string,
    ) =>
      [
        ...queryKeys.cascadeDropdown.all,
        'children',
        sourceTableSlug,
        targetTableSlug,
        fieldId,
        perPage,
        parentValue,
        term,
      ] as const,
  },

  /**
   * `dashboard`, `repository` and `passwords` live under the `extensions` prefix
   * on purpose: installing, removing or disabling an extension **must**
   * bring down the cache of what it serves. Invalidating `extensions.all` reaches the
   * three, and that is the intent.
   */

  /** `apps/dashboard` module. */
  dashboard: {
    all: ['extensions', 'apps', 'dashboard'] as const,
    stats: () => [...queryKeys.dashboard.all, 'stats'] as const,
  },

  /** `core/generate-test-data` tool. */
  testData: {
    all: ['tools', 'generate-test-data'] as const,
    status: (jobId: string) =>
      [...queryKeys.testData.all, 'status', jobId] as const,
  },

  /** `GET /setting/public`: name, logos and flags the document already needs. */
  publicSetting: {
    all: ['setting', 'public'] as const,
  },

  /** `core/bpm-modeler` tool: BPMN processes and their mapping. */
  bpm: {
    all: ['extensions', 'core', 'bpm-modeler'] as const,
    lists: () => [...queryKeys.bpm.all, 'list'] as const,
    list: (params: RowRawFilters) =>
      [...queryKeys.bpm.lists(), params] as const,
    details: () => [...queryKeys.bpm.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.bpm.details(), id] as const,
    analyze: (id: string) => [...queryKeys.bpm.detail(id), 'analyze'] as const,
  },

  /** `core/installation-import` tool: migration from another installation. */
  installationImport: {
    all: ['installation-import'] as const,
    connections: () =>
      [...queryKeys.installationImport.all, 'connections'] as const,
    tables: (connectionId: string | undefined) =>
      [...queryKeys.installationImport.all, 'tables', connectionId] as const,
    /**
     * `sampleSize` goes into the key because it goes into the query string. Without it,
     * asking for 5 samples and then 20 returned the 5 from the cache.
     */
    sourceTable: (
      connectionId: string | undefined,
      slug: string,
      sampleSize: number,
    ) =>
      [
        ...queryKeys.installationImport.all,
        'source-table',
        connectionId,
        slug,
        sampleSize,
      ] as const,
    job: (jobId: string) =>
      [...queryKeys.installationImport.all, 'job', jobId] as const,
  },

  /** `core/repository` module: remote app catalog. */
  repository: {
    all: ['extensions', 'core', 'repository'] as const,
    apps: () => [...queryKeys.repository.all, 'apps'] as const,
  },

  /** `apps/passwords` module: credential vault per channel. */
  passwords: {
    all: ['extensions', 'apps', 'passwords'] as const,
    channels: () => [...queryKeys.passwords.all, 'channels'] as const,
    entries: (channelId: string) =>
      [...queryKeys.passwords.channels(), channelId, 'entries'] as const,
    entry: (channelId: string, entryId: string) =>
      [...queryKeys.passwords.entries(channelId), entryId] as const,
  },

  /**
   * `conditional-fields` plugin.
   *
   * Both keys start from the same prefix on purpose: `config` is what the
   * editor reads (the raw rule) and `runtime` is the compiled one the form
   * consumes, and both are born from the same POST. Before, `config` had its own
   * root, so invalidating by `.all` left it behind and the editor
   * kept showing the previous version.
   */
  conditionalFields: {
    all: ['conditional-fields'] as const,
    runtime: (tableSlug: string) =>
      [...queryKeys.conditionalFields.all, 'runtime', tableSlug] as const,
    /** What the editor reads: the raw config, not the compiled runtime one. */
    config: (tableSlug: string) =>
      [...queryKeys.conditionalFields.all, 'config', tableSlug] as const,
  },
} as const
