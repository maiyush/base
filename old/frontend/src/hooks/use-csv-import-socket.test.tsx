// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { JobSocketState } from '#/hooks/use-job-socket'
import type {
  CsvImportCompletedEvent,
  CsvImportErrorEvent,
  CsvImportStatus,
} from '#/integrations/tanstack-query/queries/row'

import { useCsvImportSocket, useCsvRowsImport } from './use-csv-import-socket'

type Progress = { job_id: string; processed: number; total: number }
type SocketState = JobSocketState<
  Progress,
  CsvImportCompletedEvent,
  CsvImportErrorEvent
>

const job = vi.hoisted(() => {
  const state: {
    current: {
      isConnected: boolean
      progress: Progress | null
      completed: CsvImportCompletedEvent | null
      error: CsvImportErrorEvent | null
    }
    jobIds: Array<string | null>
  } = {
    current: {
      isConnected: true,
      progress: null,
      completed: null,
      error: null,
    },
    jobIds: [],
  }
  return state
})
const polled = vi.hoisted(() => {
  const state: { status: CsvImportStatus | null } = { status: null }
  return state
})
const importCsv = vi.hoisted(() => ({ mutateAsync: vi.fn() }))
const downloadCsvFromApi = vi.hoisted(() => vi.fn())
const handleApiError = vi.hoisted(() => vi.fn())
const toastSuccess = vi.hoisted(() => vi.fn())

vi.mock('#/hooks/use-job-socket', () => ({
  useJobSocket: (
    _namespace: string,
    _baseUrl: string,
    jobId: string | null,
  ): SocketState => {
    job.jobIds.push(jobId)
    return job.current
  },
}))
vi.mock(
  '#/integrations/tanstack-query/queries/row',
  async (importOriginal): Promise<Record<string, unknown>> => ({
    ...(await importOriginal<Record<string, unknown>>()),
    rowCsvImportStatusQueryOptions: (
      slug: string,
      jobId: string | null,
    ): object => ({
      queryKey: ['rows', 'csv-import', slug, jobId ?? ''],
      queryFn: (): CsvImportStatus | null => polled.status,
      enabled: Boolean(jobId),
    }),
  }),
)
vi.mock('#/integrations/tanstack-query/mutations/row', () => ({
  useTableRowsImportCsvMutation: (): typeof importCsv => importCsv,
}))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: (): object => ({
    useLoaderData: (): { baseUrl: string } => ({ baseUrl: 'http://api.test' }),
  }),
}))
vi.mock('#/lib/csv-export', () => ({ downloadCsvFromApi }))
vi.mock(
  '#/lib/handle-api-error',
  async (importOriginal): Promise<Record<string, unknown>> => ({
    ...(await importOriginal<Record<string, unknown>>()),
    handleApiError,
  }),
)
vi.mock('sonner', async (importOriginal): Promise<object> => {
  const original = await importOriginal<{ toast: object }>()
  return { ...original, toast: { ...original.toast, success: toastSuccess } }
})

const COMPLETED: CsvImportCompletedEvent = {
  job_id: 'j1',
  imported: 8,
  skipped: 2,
  total: 10,
}
const FAILED: CsvImportErrorEvent = {
  job_id: 'j1',
  message: 'Coluna desconhecida: preco',
  cause: 'UNKNOWN_COLUMN',
}

let client = new QueryClient()

function wrapper({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const csv = new File(['nome\nAna'], 'pedidos.csv', { type: 'text/csv' })

beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  job.current = {
    isConnected: true,
    progress: null,
    completed: null,
    error: null,
  }
  job.jobIds.length = 0
  polled.status = null
})

/**
 * The CSV import: the job socket with HTTP polling as backup, and the whole
 * flow on top of it (`frontend.md` §11.1: the typecheck does not see a dropped
 * call).
 */
describe('useCsvImportSocket', () => {
  it('takes the outcome of the socket and stops polling', () => {
    job.current = { ...job.current, completed: COMPLETED }
    const { result } = renderHook(
      () => useCsvImportSocket('http://api.test', 'pedidos', 'j1'),
      { wrapper },
    )

    expect(result.current.completed).toEqual(COMPLETED)
    // Settled by the socket, the poll is off: no query for the job exists.
    expect(
      client
        .getQueryCache()
        .find({ queryKey: ['rows', 'csv-import', 'pedidos', 'j1'] }),
    ).toBeUndefined()
  })

  it('takes the outcome of polling when the socket does not deliver', async () => {
    polled.status = { status: 'completed', result: COMPLETED }
    const { result } = renderHook(
      () => useCsvImportSocket('http://api.test', 'pedidos', 'j1'),
      { wrapper },
    )

    await waitFor(() => expect(result.current.completed).toEqual(COMPLETED))
  })

  it('takes a polled error too', async () => {
    polled.status = { status: 'error', result: FAILED }
    const { result } = renderHook(
      () => useCsvImportSocket('http://api.test', 'pedidos', 'j1'),
      { wrapper },
    )

    await waitFor(() => expect(result.current.error).toEqual(FAILED))
  })
})

describe('useCsvRowsImport', () => {
  async function started(): Promise<{
    readonly result: { readonly current: ReturnType<typeof useCsvRowsImport> }
    readonly rerender: () => void
  }> {
    importCsv.mutateAsync.mockResolvedValue({ jobId: 'j1' })
    const hook = renderHook(() => useCsvRowsImport('pedidos'), { wrapper })
    act(() => hook.result.current.selectFile(csv))
    await act(() => hook.result.current.submit())
    return hook
  }

  it('uploads the file and follows the job of the upload', async () => {
    const { result } = await started()

    expect(importCsv.mutateAsync).toHaveBeenCalledWith({
      slug: 'pedidos',
      file: csv,
    })
    expect(result.current.phase).toBe('processing')
    expect(job.jobIds.at(-1)).toBe('j1')
  })

  it('shows progress as a percent', async () => {
    const { result, rerender } = await started()

    job.current = {
      ...job.current,
      progress: { job_id: 'j1', processed: 3, total: 4 },
    }
    rerender()

    expect(result.current.percent).toBe(75)
  })

  it('on completion keeps the summary, refreshes the rows and toasts', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const { result, rerender } = await started()

    job.current = { ...job.current, completed: COMPLETED }
    rerender()

    expect(result.current.phase).toBe('done')
    expect(result.current.result).toEqual(COMPLETED)
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce())
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toContainEqual(queryKeys.rows.lists('pedidos'))
  })

  it('a job error becomes the error message of the screen', async () => {
    const { result, rerender } = await started()

    job.current = { ...job.current, error: FAILED }
    rerender()

    expect(result.current.phase).toBe('error')
    expect(result.current.errorMsg).toBe('Coluna desconhecida: preco')
  })

  it('a failed upload shows the error and starts no job', async () => {
    importCsv.mutateAsync.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useCsvRowsImport('pedidos'), {
      wrapper,
    })
    act(() => result.current.selectFile(csv))

    await act(() => result.current.submit())

    expect(result.current.phase).toBe('error')
    expect(result.current.errorMsg).toEqual(expect.any(String))
    expect(job.jobIds.every((id) => id === null)).toBe(true)
  })

  it('does not submit without a file', async () => {
    const { result } = renderHook(() => useCsvRowsImport('pedidos'), {
      wrapper,
    })

    await act(() => result.current.submit())

    expect(importCsv.mutateAsync).not.toHaveBeenCalled()
    expect(result.current.phase).toBe('idle')
  })

  it('reset clears file, phase and summary', async () => {
    const { result, rerender } = await started()
    job.current = { ...job.current, completed: COMPLETED }
    rerender()

    act(() => result.current.reset())

    expect(result.current).toMatchObject({
      phase: 'idle',
      file: null,
      result: null,
      errorMsg: null,
    })
  })

  it('downloads the template of the table, and reports a failed download', async () => {
    const { result } = renderHook(() => useCsvRowsImport('pedidos'), {
      wrapper,
    })

    await act(() => result.current.downloadTemplate())
    expect(downloadCsvFromApi).toHaveBeenCalledWith(
      expect.stringContaining('/tables/pedidos/rows/imports/csv/template'),
      {},
      'template-pedidos.csv',
    )

    downloadCsvFromApi.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.downloadTemplate())
    expect(handleApiError).toHaveBeenCalledOnce()
  })
})
