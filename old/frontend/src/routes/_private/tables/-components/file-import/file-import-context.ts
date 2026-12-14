import React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'
import type { FileImportStep } from '#/lib/entity'
import { FILE_IMPORT_STEPS } from '#/lib/entity'
import type {
  Merge,
  WorkspaceTableImportAnalyzeResponse,
  WorkspaceTableImportUploadResponse,
} from '@lowcodejs/shared'

/**
 * What is **not** a form field.
 *
 * The mapping itself (table name, columns, style) lives in a single `useForm`, in the
 * root component; here stay the import session and what the screen needs
 * to draw — upload response, analysis result, column open in the
 * panel, job id. Separating the two is what lets the navigation between steps be
 * `form.trigger([...])` instead of a second place keeping validity.
 */
type FileImportState = {
  readonly step: number
  /** The file picked on step 1, before uploading. */
  readonly file: File | null
  readonly importId: string | null
  readonly upload: WorkspaceTableImportUploadResponse | null
  readonly analysis: WorkspaceTableImportAnalyzeResponse | null
  /** Index of the column open in the step 3 configuration panel. */
  readonly selectedColumn: number | null
  readonly jobId: string | null
}

export type FileImportContextValue = Merge<
  FileImportState,
  {
    goTo: (step: number) => void
    setFile: (file: File | null) => void
    /** A new upload invalidates the analysis, selection and job of the previous attempt. */
    setUpload: (upload: WorkspaceTableImportUploadResponse | null) => void
    setAnalysis: (analysis: WorkspaceTableImportAnalyzeResponse | null) => void
    setSelectedColumn: (index: number | null) => void
    setJobId: (jobId: string | null) => void
  }
>

const FileImportContext = React.createContext<FileImportContextValue | null>(
  null,
)

export const FileImportProvider = FileImportContext.Provider

/**
 * The wizard state, for whoever is inside it. The `consumer` goes into the
 * message so the error says **which** subcomponent was left outside the provider.
 */
export function useFileImport(consumer: string): FileImportContextValue {
  return useRequiredContext(FileImportContext, consumer, 'TableFileImport')
}

/** The state the wizard opens with, and where `jobId === null` goes back to. */
const INITIAL_STATE: FileImportState = {
  step: 0,
  file: null,
  importId: null,
  upload: null,
  analysis: null,
  selectedColumn: null,
  jobId: null,
}

export function useFileImportState(): FileImportContextValue {
  const [state, setState] = React.useState<FileImportState>(INITIAL_STATE)

  const goTo = (step: number): void => {
    // The clamp lives here and not on each button: the stepper navigates by index and the
    // footer by increment, and both go wrong at the edge in different ways.
    const last = FILE_IMPORT_STEPS.length - 1
    setState((current) => ({
      ...current,
      step: Math.min(Math.max(step, 0), last),
    }))
  }

  const setFile = (file: File | null): void => {
    setState((current) => ({ ...current, file }))
  }

  const setUpload = (
    upload: WorkspaceTableImportUploadResponse | null,
  ): void => {
    setState((current) => ({
      ...current,
      upload,
      importId: upload?.importId ?? null,
      // New file, old analysis: without this step 3 would keep
      // showing the previous file columns.
      analysis: null,
      selectedColumn: null,
      jobId: null,
    }))
  }

  const setAnalysis = (
    analysis: WorkspaceTableImportAnalyzeResponse | null,
  ): void => {
    setState((current) => ({ ...current, analysis }))
  }

  const setSelectedColumn = (index: number | null): void => {
    setState((current) => ({ ...current, selectedColumn: index }))
  }

  const setJobId = (jobId: string | null): void => {
    setState((current) => ({ ...current, jobId }))
  }

  return {
    ...state,
    goTo,
    setFile,
    setUpload,
    setAnalysis,
    setSelectedColumn,
    setJobId,
  }
}

/**
 * The step name by index. `goTo` clamps, so the index never leaves
 * the list range; the `undefined` in the type only forces the caller to say so.
 */
export function stepAt(index: number): FileImportStep | undefined {
  return FILE_IMPORT_STEPS[index]
}
