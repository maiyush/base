import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import { downloadArchiveFromApi } from '#/lib/csv-export'
import type { ArchiveDownload } from '#/lib/csv-export'
import type {
  DryRunReport,
  ImportConnectionView,
  MigrationPlanView,
} from '#/lib/installation-import'
import type {
  CloneTableCreateResponse,
  CloneTableCreateValidator,
  JsonObject,
  JsonValue,
  z,
} from '@lowcodejs/shared'

import type { HTTPError } from '../../http'
import { LONG_TIMEOUT, apiPath, request } from '../../http'
import type {
  BpmAction,
  BpmElement,
  BpmProcess,
  BpmServiceKind,
  DocTranscriptionConfig,
  ExportTableResult,
  ImportTableResult,
  RepositoryInstallResult,
  TestDataEstimate,
} from '../../queries/extensions/core'
import { BPM_PATH } from '../../queries/extensions/core'
import { longInit, useIdRouteMutation, useJsonMutation } from '../_shared'
import type { IdPayload, MutationProps } from '../_shared'

/**
 * The clone body as the client sends it: `copyDataTableIds` defaults to none
 * on the server.
 */
type CloneTableInput = z.input<typeof CloneTableCreateValidator>

// -------------------------------------------------------------------------
// use-clone-table
// -------------------------------------------------------------------------

export function useTableCloneMutation(
  options?: MutationProps<CloneTableCreateResponse, CloneTableInput>,
): UseMutationResult<CloneTableCreateResponse, HTTPError, CloneTableInput> {
  // With data, the clone copies the rows inside the request.
  return useJsonMutation('/tools/clone-table', 'POST', options, longInit)
}

// -------------------------------------------------------------------------
// use-doc-transcription-config-update
// -------------------------------------------------------------------------

type UpdateConfigPayload = {
  apiUrl?: string | null
  apiKey?: string | null
  model?: string | null
  documentTypes?: DocTranscriptionConfig['documentTypes']
}

export function useDocTranscriptionConfigUpdateMutation(
  options?: MutationProps<DocTranscriptionConfig, UpdateConfigPayload>,
): UseMutationResult<DocTranscriptionConfig, HTTPError, UpdateConfigPayload> {
  return useJsonMutation('/tools/doc-transcription/config', 'PATCH', options)
}

// -------------------------------------------------------------------------
// use-doc-transcription-transcribe
// -------------------------------------------------------------------------

export type TranscribeField = {
  key: string
  label: string
  type: 'string' | 'date' | 'number' | 'boolean'
  value: string | number | boolean | null
}

export type TranscribeResult = {
  documentTypeId: string
  documentTypeName: string
  fields: Array<TranscribeField>
  // The raw response of the external transcription API: JSON of unknown shape,
  // not `unknown`; reading a key from it still requires narrowing.
  raw: JsonValue
}

type UseDocTranscriptionTranscribeOptions = MutationProps<
  TranscribeResult,
  FormData
>

export function useDocTranscriptionTranscribeMutation(
  options?: UseDocTranscriptionTranscribeOptions,
): UseMutationResult<TranscribeResult, HTTPError, FormData> {
  return useMutation<TranscribeResult, HTTPError, FormData>({
    ...options,
    mutationFn: async (formData: FormData) => {
      // No explicit `Content-Type`: `FormData` builds its own, with the
      // `boundary` that separates the parts, and `request()` knows not to overwrite it.
      // Declaring `multipart/form-data` by hand leaves the server looking for a
      // boundary the header does not have, and the file arrives as an empty body.
      // The external API (OCR/LLM) takes the time it takes; the common cap aborted
      // on the client before it responded.
      return request<TranscribeResult>('/tools/doc-transcription/transcribe', {
        method: 'POST',
        body: formData,
        timeout: LONG_TIMEOUT,
      })
    },
  })
}

// -------------------------------------------------------------------------
// /e/core/repository: install an app from the catalog
// -------------------------------------------------------------------------

/** The `jobId` belongs to the client: it correlates the progress bar with the
 * importer events. The server does not invent it. */
type RepositoryInstallPayload = { appId: string; jobId: string }

export function useRepositoryInstallMutation(
  options?: MutationProps<RepositoryInstallResult, RepositoryInstallPayload>,
): UseMutationResult<
  RepositoryInstallResult,
  HTTPError,
  RepositoryInstallPayload
> {
  // Runs the same table importer, inside the request.
  return useJsonMutation(
    '/e/core/repository/install',
    'POST',
    options,
    longInit,
  )
}

// -------------------------------------------------------------------------
// /tools/export-table e /tools/import-table
// -------------------------------------------------------------------------

type ExportTablePayload = {
  slugs: Array<string>
  exportType: string
  acknowledgeMissingRelationships: boolean
}

export function useTableExportMutation(
  options?: MutationProps<ExportTableResult, ExportTablePayload>,
): UseMutationResult<ExportTableResult, HTTPError, ExportTablePayload> {
  return useJsonMutation('/tools/export-table', 'POST', options, longInit)
}

/**
 * The export with the attached files: the zip (`pacote.json`, `arquivos.json` and
 * the `arquivos/` folder) goes down through the browser, and the result is the attachment count.
 */
export function useTableExportArchiveMutation(
  options?: MutationProps<ArchiveDownload, ExportTablePayload>,
): UseMutationResult<ArchiveDownload, HTTPError, ExportTablePayload> {
  return useMutation<ArchiveDownload, HTTPError, ExportTablePayload>({
    ...options,
    mutationFn: function (payload) {
      return downloadArchiveFromApi(
        '/tools/export-table/archive',
        payload,
        'lowcodejs.zip',
      )
    },
  })
}

/**
 * The body comes ready: renames, mode and `jobId` are the wizard's decision.
 * `JsonValue` and not `JsonObject` because the imported package comes from a
 * `JSON.parse` and the screen describes it with its own type; what matters here is
 * that it serializes.
 */
type ImportTablePayload = {
  body: JsonValue
  /**
   * The "Export with files" `.zip`. Present, the import goes through
   * `/tools/import-table/archive` as multipart: the package comes from the zip
   * and the `body` (without `fileContent`) follows in the `options` field,
   * before the file.
   */
  archive: File | null
}

export function useTableImportMutation(
  options?: MutationProps<ImportTableResult, ImportTablePayload>,
): UseMutationResult<ImportTableResult, HTTPError, ImportTablePayload> {
  return useMutation<ImportTableResult, HTTPError, ImportTablePayload>({
    ...options,
    mutationFn: function ({ body, archive }) {
      // The import runs entirely inside the request (the socket only narrates the
      // progress): with the common cap the client aborted at 15s with "não foi
      // possível conectar" and the import finished anyway.
      if (archive) {
        const formData = new FormData()
        formData.append('options', JSON.stringify(body))
        formData.append('file', archive)
        // No `Content-Type`: the `FormData` builds its own, with the boundary.
        return request<ImportTableResult>('/tools/import-table/archive', {
          method: 'POST',
          body: formData,
          timeout: LONG_TIMEOUT,
        })
      }
      return request<ImportTableResult>('/tools/import-table', {
        method: 'POST',
        body: JSON.stringify(body),
        timeout: LONG_TIMEOUT,
      })
    },
  })
}

// -------------------------------------------------------------------------
// /tools/installation-import
// -------------------------------------------------------------------------

const IMPORT = '/tools/installation-import'

export function useImportConnectionCreateMutation(
  options?: MutationProps<ImportConnectionView, JsonObject>,
): UseMutationResult<ImportConnectionView, HTTPError, JsonObject> {
  // Opens the connection to the source Mongo and tests it: third-party network.
  return useJsonMutation(
    IMPORT.concat('/connections'),
    'POST',
    options,
    longInit,
  )
}

export function useImportPlanCreateMutation(
  options?: MutationProps<MigrationPlanView, JsonObject>,
): UseMutationResult<MigrationPlanView, HTTPError, JsonObject> {
  // Reads the schema and samples each source table to suggest the mapping.
  return useJsonMutation(IMPORT.concat('/plans'), 'POST', options, longInit)
}

/**
 * Saves the pairing adjusted on the mapping screen. Without this the user's
 * decision would not survive a reload, and the dry-run would keep
 * looking at the automatic suggestion.
 */
type ImportPlanUpdatePayload = { planId: string; body: JsonObject }

export function useImportPlanUpdateMutation(
  options?: MutationProps<MigrationPlanView, ImportPlanUpdatePayload>,
): UseMutationResult<MigrationPlanView, HTTPError, ImportPlanUpdatePayload> {
  return useMutation<MigrationPlanView, HTTPError, ImportPlanUpdatePayload>({
    ...options,
    mutationFn: function ({ planId, body }) {
      return request<MigrationPlanView>(
        IMPORT.concat(apiPath`/plans/${planId}`),
        { method: 'PATCH', body: JSON.stringify(body) },
      )
    },
  })
}

type ImportDryRunPayload = { planId: string; limit?: number }

export function useImportPlanDryRunMutation(
  options?: MutationProps<DryRunReport, ImportDryRunPayload>,
): UseMutationResult<DryRunReport, HTTPError, ImportDryRunPayload> {
  return useMutation<DryRunReport, HTTPError, ImportDryRunPayload>({
    ...options,
    mutationFn: function ({ planId, limit = 20 }) {
      return request<DryRunReport>(
        IMPORT.concat(apiPath`/plans/${planId}/dry-run`),
        // Converts a sample of each table reading from the source.
        {
          method: 'POST',
          body: JSON.stringify({ limit }),
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

type ImportApplyPayload = { planId: string }

type ImportApplyResult = { jobId: string; status: string }

export function useImportPlanApplyMutation(
  options?: MutationProps<ImportApplyResult, ImportApplyPayload>,
): UseMutationResult<ImportApplyResult, HTTPError, ImportApplyPayload> {
  return useMutation<ImportApplyResult, HTTPError, ImportApplyPayload>({
    ...options,
    mutationFn: function ({ planId }) {
      return request<ImportApplyResult>(
        IMPORT.concat(apiPath`/plans/${planId}/apply`),
        { method: 'POST' },
      )
    },
  })
}

export function useTestDataEstimateMutation(
  options?: MutationProps<TestDataEstimate, JsonObject>,
): UseMutationResult<TestDataEstimate, HTTPError, JsonObject> {
  return useJsonMutation('/tools/generate-test-data/estimate', 'POST', options)
}

export function useTestDataGenerateMutation(
  options?: MutationProps<{ jobId: string }, JsonObject>,
): UseMutationResult<{ jobId: string }, HTTPError, JsonObject> {
  return useJsonMutation('/tools/generate-test-data', 'POST', options)
}

// ---------------------------------------------------------------------------
// /tools/bpm-modeler
// ---------------------------------------------------------------------------

export type BpmProcessPayload = { title: string; xml: string }

type BpmProcessUpdatePayload = { _id: string; body: BpmProcessPayload }

/** A mapping row as it comes back on Save (mirror of `BpmApplyValidator`). */
export type BpmApplyRow = {
  bpmnId: string
  enabled?: boolean
  config?: {
    tableId?: string
    action?: BpmAction
    kind?: BpmServiceKind
    formSchema?: JsonObject | null
    dmnXml?: string
  }
  remapTo?: string
  remove?: boolean
}

type BpmApplyPayload = { _id: string; rows: Array<BpmApplyRow> }

export type BpmApplyResult = {
  elements: Array<BpmElement>
  createdTables: Array<{ _id: string; name: string; slug: string }>
  touchedMethods: Array<{
    tableSlug: string
    methodKey: 'beforeSave' | 'afterSave'
  }>
}

export function useBpmProcessCreateMutation(
  options?: MutationProps<BpmProcess, BpmProcessPayload>,
): UseMutationResult<BpmProcess, HTTPError, BpmProcessPayload> {
  return useJsonMutation(BPM_PATH, 'POST', options)
}

export function useBpmProcessUpdateMutation(
  options?: MutationProps<BpmProcess, BpmProcessUpdatePayload>,
): UseMutationResult<BpmProcess, HTTPError, BpmProcessUpdatePayload> {
  return useMutation<BpmProcess, HTTPError, BpmProcessUpdatePayload>({
    ...options,
    mutationFn: function ({ _id, body }) {
      return request<BpmProcess>(BPM_PATH.concat(apiPath`/${_id}`), {
        method: 'PUT',
        body: JSON.stringify(body),
      })
    },
  })
}

export function useBpmProcessSendToTrashMutation(
  options?: MutationProps<BpmProcess, IdPayload>,
): UseMutationResult<BpmProcess, HTTPError, IdPayload> {
  return useIdRouteMutation(BPM_PATH, 'PATCH', '/trash', options)
}

export function useBpmProcessRestoreMutation(
  options?: MutationProps<BpmProcess, IdPayload>,
): UseMutationResult<BpmProcess, HTTPError, IdPayload> {
  return useIdRouteMutation(BPM_PATH, 'PATCH', '/restore', options)
}

export function useBpmProcessDeleteMutation(
  options?: MutationProps<BpmProcess, IdPayload>,
): UseMutationResult<BpmProcess, HTTPError, IdPayload> {
  return useIdRouteMutation(BPM_PATH, 'DELETE', '', options)
}

export function useBpmApplyMutation(
  options?: MutationProps<BpmApplyResult, BpmApplyPayload>,
): UseMutationResult<BpmApplyResult, HTTPError, BpmApplyPayload> {
  return useMutation<BpmApplyResult, HTTPError, BpmApplyPayload>({
    ...options,
    mutationFn: function ({ _id, rows }) {
      return request<BpmApplyResult>(
        BPM_PATH.concat(apiPath`/${_id}/apply`),
        // Compiles the process and rewrites the scripts of each mapped table.
        {
          method: 'POST',
          body: JSON.stringify({ rows }),
          timeout: LONG_TIMEOUT,
        },
      )
    },
  })
}

export type BpmSuggestion = { rows: Array<BpmApplyRow> }

export function useBpmSuggestMutation(
  options?: MutationProps<BpmSuggestion, IdPayload>,
): UseMutationResult<BpmSuggestion, HTTPError, IdPayload> {
  return useMutation<BpmSuggestion, HTTPError, IdPayload>({
    ...options,
    mutationFn: function ({ _id }) {
      return request<BpmSuggestion>(
        BPM_PATH.concat(apiPath`/${_id}/suggest`),
        // LLM call: takes tens of seconds, easily.
        { method: 'POST', timeout: LONG_TIMEOUT },
      )
    },
  })
}
