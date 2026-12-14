import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type {
  ImportConnectionView,
  ImportJobView,
  SourceTable,
  SourceTableSummary,
} from '#/lib/installation-import'
import { search } from '#/lib/list-search'
import { shapeGuard } from '#/lib/payload-guard'
import type {
  JsonObject,
  Paginated,
  RowRawFilters,
  UserRef,
} from '@lowcodejs/shared'

import { apiPath, request, requestChecked } from '../../http'
import type { ReadOptions } from '../_shared'

export type DocResponseField = {
  key: string
  label: string
  type: 'string' | 'date' | 'number' | 'boolean'
}

export type DocumentType = {
  id: string
  name: string
  description: string | null
  responseFields: Array<DocResponseField>
}

export type DocTranscriptionConfig = {
  apiUrl: string | null
  /**
   * The key is write-only: the backend never returns it, it only says whether one is saved.
   * The type declared `apiKey`, which always arrived `undefined`, and invited
   * the next person to show or resend a secret the screen does not have.
   */
  apiKeyConfigured: boolean
  model: string | null
  documentTypes: Array<DocumentType>
}

// ---------------------------------------------------------------------------
// /tools/doc-transcription/config
// ---------------------------------------------------------------------------

export const docTranscriptionConfigQueryOptions = (): ReadOptions<
  DocTranscriptionConfig,
  ReturnType<typeof queryKeys.docTranscription.config>
> =>
  queryOptions({
    queryKey: queryKeys.docTranscription.config(),
    queryFn: async ({ signal }) =>
      request<DocTranscriptionConfig>('/tools/doc-transcription/config', {
        signal,
      }),
  })

/** What '/tools/import-table' returns. */
export type ImportTableResult = {
  tableId: string
  slug: string
  importedFields: number
  importedRows: number
  importedMenus: number
  tables: Array<{ tableId: string; slug: string; name: string }>
  /** Only in the `.zip` import: attachments that came back and the ones left out. */
  restoredFiles?: number
  skippedFiles?: number
}

/** The package '/tools/export-table' returns, ready to become a file. */
export type ExportTableResult = {
  header: { exportType: string; tablesCount: number; menusCount: number }
  tables: Array<unknown>
  menus: Array<unknown>
}

// ---------------------------------------------------------------------------
// /e/core/repository: the response shape
// ---------------------------------------------------------------------------

/** A catalog app, as the `GET /e/core/repository/apps` proxy returns it. */
export type RepositoryApp = {
  id: string
  name: string
  description: string
  category: string
  version: string
  author: string
  /** Names of the tables the package creates. */
  tables: Array<string>
  /**
   * `false` when the publisher already knows the install will refuse the package.
   * An older hub does not send the field, and the proxy returns it as `true`.
   */
  installable: boolean
  /** Error code the install would return; only with `installable: false`. */
  notInstallableReason?: string
}

export type RepositoryInstallResult = {
  importedFields: number
  importedRows: number
  importedMenus: number
  tables: Array<{ tableId: string; slug: string; name: string }>
  renamed: Array<{ from: string; to: string }>
}

// ---------------------------------------------------------------------------
// /e/core/repository
// ---------------------------------------------------------------------------

/**
 * Remote catalog, served by the backend. The global one-minute `staleTime`
 * works: the catalog is curated, not a feed.
 */
export const repositoryAppsQueryOptions = (): ReadOptions<
  Array<RepositoryApp>,
  ReturnType<typeof queryKeys.repository.apps>
> =>
  queryOptions({
    queryKey: queryKeys.repository.apps(),
    queryFn: async ({ signal }) =>
      request<Array<RepositoryApp>>('/e/core/repository/apps', { signal }),
  })

// ---------------------------------------------------------------------------
// /tools/installation-import
// ---------------------------------------------------------------------------

const isImportConnectionList = shapeGuard<{
  data: Array<ImportConnectionView>
}>({ data: 'array' })

export const importConnectionsQueryOptions = (): ReadOptions<
  Array<ImportConnectionView>,
  ReturnType<typeof queryKeys.installationImport.connections>
> =>
  queryOptions({
    queryKey: queryKeys.installationImport.connections(),
    queryFn: async ({ signal }) => {
      const response = await requestChecked(
        '/tools/installation-import/connections',
        isImportConnectionList,
        { signal },
      )
      return response.data
    },
  })

const isSourceTableList = shapeGuard<{ data: Array<SourceTableSummary> }>({
  data: 'array',
})

export const importSourceTablesQueryOptions = (
  connectionId: string,
): ReadOptions<
  Array<SourceTableSummary>,
  ReturnType<typeof queryKeys.installationImport.tables>
> =>
  queryOptions({
    queryKey: queryKeys.installationImport.tables(connectionId),
    queryFn: async ({ signal }) => {
      const response = await requestChecked(
        apiPath`/tools/installation-import/connections/${connectionId}/tables`,
        isSourceTableList,
        { signal },
      )
      return response.data
    },
    enabled: Boolean(connectionId),
  })

export const importSourceTableQueryOptions = (
  connectionId: string,
  table: string,
  sampleSize = 5,
): ReadOptions<
  SourceTable,
  ReturnType<typeof queryKeys.installationImport.sourceTable>
> =>
  queryOptions({
    queryKey: queryKeys.installationImport.sourceTable(
      connectionId,
      table,
      sampleSize,
    ),
    queryFn: async ({ signal }) =>
      request<SourceTable>(
        apiPath`/tools/installation-import/connections/${connectionId}/tables/${table}`.concat(
          search({ sampleSize }),
        ),
        { signal },
      ),
    enabled: Boolean(connectionId) && Boolean(table),
  })

export const importJobQueryOptions = (
  jobId: string,
): ReadOptions<
  ImportJobView,
  ReturnType<typeof queryKeys.installationImport.job>
> =>
  queryOptions({
    queryKey: queryKeys.installationImport.job(jobId),
    queryFn: async ({ signal }) =>
      request<ImportJobView>(
        apiPath`/tools/installation-import/jobs/${jobId}`,
        {
          signal,
        },
      ),
    enabled: Boolean(jobId),
  })

export type TestDataJobStatus =
  'idle' | 'pending' | 'processing' | 'completed' | 'failed'

/** What the `/status/:jobId` polling returns. */
export type TestDataStatus = {
  status: TestDataJobStatus
  processed?: number
  total?: number
  percentage?: number
  error?: string | null
}

/** What `POST /tools/generate-test-data/estimate` returns. */
export type TestDataEstimate = {
  requested: number
  rowBytes: number
  realTargetQuantity: number
  simulatedQuantity: number
  estimatedRealBytes: number
  estimatedRealBytesHuman: string
  cappedBy: 'requested' | 'hard_cap' | 'budget'
  willSimulate: boolean
  warnings: Array<string>
}

/**
 * `staleTime: 0` on purpose: it is job status, read in a loop. With the one-minute
 * default the polling `query()` would return the cache and the bar would freeze.
 */
export const testDataStatusQueryOptions = (
  jobId: string,
): ReadOptions<TestDataStatus, ReturnType<typeof queryKeys.testData.status>> =>
  queryOptions({
    queryKey: queryKeys.testData.status(jobId),
    queryFn: async ({ signal }) =>
      request<TestDataStatus>(
        apiPath`/tools/generate-test-data/status/${jobId}`,
        { signal },
      ),
    enabled: Boolean(jobId),
    staleTime: 0,
  })

// ---------------------------------------------------------------------------
// /tools/bpm-modeler: the response shape
// ---------------------------------------------------------------------------

export type BpmElementType =
  | 'userTask'
  | 'serviceTask'
  | 'sendTask'
  | 'businessRuleTask'
  | 'exclusiveGateway'

/** Mirror of `BPM_ACTIONS` / `BPM_SERVICE_KINDS` from the backend model. */
export const BPM_ACTIONS = ['both', 'add', 'edit'] as const

export const BPM_SERVICE_KINDS = ['email', 'notify', 'custom'] as const

export type BpmAction = (typeof BPM_ACTIONS)[number]

export type BpmServiceKind = (typeof BPM_SERVICE_KINDS)[number]

/** A diagram element and what it does on the mapped table. */
export type BpmElement = {
  bpmnId: string
  type: BpmElementType
  name: string
  enabled: boolean
  config: {
    tableId: string | null
    tableSlug: string | null
    action: BpmAction | null
    formSchema: JsonObject | null
    kind: BpmServiceKind | null
    sourceBpmnId: string | null
    dmnXml: string | null
  }
  methodKey: 'beforeSave' | 'afterSave' | null
  mappedAt: string | null
}

export type BpmProcess = {
  _id: string
  title: string
  /** Empty in the listing; the grid does not load the diagram. */
  xml: string
  owner: UserRef | string
  elements: Array<BpmElement>
  trashed: boolean
  trashedAt: string | null
  createdAt: string
  updatedAt: string
}

export type BpmMappingState = 'new' | 'mapped' | 'changed' | 'missing'

export type BpmMappingRow = {
  bpmnId: string
  type: BpmElementType
  name: string
  state: BpmMappingState
  sourceBpmnId: string | null
  element: BpmElement | null
}

export type BpmAnalysis = {
  rows: Array<BpmMappingRow>
  unmapped: Array<{ bpmnId: string; name: string; type: BpmElementType }>
}

// ---------------------------------------------------------------------------
// /tools/bpm-modeler
// ---------------------------------------------------------------------------

/** The tool routes prefix; `mutations/extensions/core.ts` uses the same one. */
export const BPM_PATH = '/tools/bpm-modeler'

export const bpmProcessesQueryOptions = (
  params: RowRawFilters,
): ReadOptions<Paginated<BpmProcess>, ReturnType<typeof queryKeys.bpm.list>> =>
  queryOptions({
    queryKey: queryKeys.bpm.list(params),
    queryFn: async ({ signal }) =>
      request<Paginated<BpmProcess>>(BPM_PATH.concat(search(params)), {
        signal,
      }),
    placeholderData: keepPreviousData,
  })

export const bpmProcessQueryOptions = (
  id: string,
): ReadOptions<BpmProcess, ReturnType<typeof queryKeys.bpm.detail>> =>
  queryOptions({
    queryKey: queryKeys.bpm.detail(id),
    queryFn: async ({ signal }) =>
      request<BpmProcess>(BPM_PATH.concat(apiPath`/${id}`), {
        signal,
      }),
  })

/**
 * The analysis is a read, but the verb is POST: it parses the XML on the server. It
 * lives as a query so the mapping screen can invalidate by prefix after apply.
 */
export const bpmProcessAnalysisQueryOptions = (
  id: string,
): ReadOptions<BpmAnalysis, ReturnType<typeof queryKeys.bpm.analyze>> =>
  queryOptions({
    queryKey: queryKeys.bpm.analyze(id),
    queryFn: async ({ signal }) =>
      request<BpmAnalysis>(BPM_PATH.concat(apiPath`/${id}/analyze`), {
        method: 'POST',
        signal,
      }),
  })
