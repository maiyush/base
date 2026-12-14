import { createIsomorphicFn } from '@tanstack/react-start'
import { toast } from 'sonner'

import { LONG_TIMEOUT, send } from '#/integrations/tanstack-query/http'
import { handleApiError } from '#/lib/handle-api-error'
import { formatInstantIn } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'
import type { RowRawFilters } from '@lowcodejs/shared'

import { search } from './list-search'

/**
 * The return of the lists' CSV exports: toast on success, error through
 * `handleApiError`. It was the same pair of callbacks in each screen that exports.
 */
export const CSV_EXPORT_FEEDBACK = {
  onSuccess(): void {
    toast.success(m.kit_csv_export_csv_downloaded())
  },
  onError(error: unknown): void {
    handleApiError(error, {
      context: m.feedback_csv_export_error_exporting_csv(),
    })
  },
}

/**
 * Extracts the `filename` from a `Content-Disposition` header (RFC 6266).
 * Accepts both `filename="..."` and `filename*=UTF-8''...`.
 * Returns `null` if the header is missing or cannot be parsed.
 */
function extractFilenameFromContentDisposition(
  header: string | null | undefined,
): string | null {
  if (!header) return null

  const utf8Match = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''))
    } catch {
      // Malformed `filename*`: try the plain `filename`.
    }
  }

  const plainMatch = /filename="?([^";]+)"?/i.exec(header)
  if (plainMatch?.[1]) return plainMatch[1].trim()

  return null
}

/**
 * Downloads a CSV from a backend endpoint honoring the `Content-Disposition`
 * filename when present.
 *
 * Uses `send()` and not `request<T>()` because it needs the raw `Response`: the body is
 * binary and the file name comes in a header. And `send()` and not a loose `fetch`
 * because the download has to renew the session on 401 like any other
 * call; with axios that came for free through the interceptor, and would be lost silently.
 *
 * The double branch that read the header in two ways went away with axios: here it is
 * always a `Headers`, with `get()`.
 */
export async function downloadCsvFromApi(
  path: string,
  params: RowRawFilters = {},
  fallbackFilename = 'export.csv',
): Promise<void> {
  const response = await send(path.concat(search(params)))

  const filename =
    extractFilenameFromContentDisposition(
      response.headers.get('content-disposition'),
    ) ?? fallbackFilename

  downloadBlob(await response.blob(), filename)
}

/** What the server counted in the zip of the export with files. */
export type ArchiveDownload = {
  filesIncluded: number
  filesSkipped: number
}

/**
 * Downloads the zip of a backend `POST`, by the `Content-Disposition` `filename`.
 * Same reason as `downloadCsvFromApi`: `send()` because of the raw `Response` and the
 * session renewal. The files export reads each binary from storage inside the
 * request, so the deadline is the long one.
 *
 * `X-Export-Files-Included` and `X-Export-Files-Skipped` say how many attachments
 * went in and how many were left out for lack of the binary.
 */
export async function downloadArchiveFromApi(
  path: string,
  body: unknown,
  fallbackFilename = 'export.zip',
): Promise<ArchiveDownload> {
  const response = await send(path, {
    method: 'POST',
    body: JSON.stringify(body),
    timeout: LONG_TIMEOUT,
  })

  const filename =
    extractFilenameFromContentDisposition(
      response.headers.get('content-disposition'),
    ) ?? fallbackFilename

  downloadBlob(await response.blob(), filename)

  return {
    filesIncluded: Number(response.headers.get('x-export-files-included')),
    filesSkipped: Number(response.headers.get('x-export-files-skipped')),
  }
}

/**
 * A cell starting with one of these becomes a formula when the CSV is opened in Excel,
 * LibreOffice or Sheets. TAB and CR are included because the spreadsheet eats them before
 * deciding what the cell is.
 */
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r'])

/** Signed number: `-5`, `+3,14`. It is not a formula, and gets no apostrophe. */
const PLAIN_NUMBER = /^[+-]?\d+([.,]\d+)?$/

/**
 * A CSV cell, ready to concatenate: formula neutralized and quotes
 * escaped.
 *
 * The logs export content comes from the audit log, which the attacker writes:
 * `=HYPERLINK(...)` or `=IMPORTXML(...)` in a cell exfiltrate data from the spreadsheet
 * of whoever opens the file. The apostrophe is the marker spreadsheets understand
 * as "this is text"; it does not show in the cell.
 *
 * Signed numbers are left out: `-5` is not a formula, and prefixing it would break the
 * sum of whoever opens the export. A date (`2026-08-28`) does not start with a trigger.
 *
 * It lives here, and not in each route's `-components/`: both log exports
 * wrote the same escape, and one of them would fall behind on the next fix.
 */
export function csvCell(value: unknown): string {
  let cell = String(value)

  if (
    cell.length > 0 &&
    FORMULA_TRIGGERS.has(cell.charAt(0)) &&
    !PLAIN_NUMBER.test(cell)
  ) {
    cell = `'${cell}`
  }

  const escaped = cell.replace(/"/g, '""')
  if (/[",\n]/.test(cell)) return `"${escaped}"`
  return escaped
}

/** Rows of cells as CSV text: each cell through `csvCell`, one row per `\n`. */
export function csvTable(rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

/**
 * Downloads a client-built CSV as `<name>_<date-time>.csv` and reports
 * how many records went.
 */
export function saveCsvFile(csv: string, name: string, count: number): void {
  const stamp = formatInstantIn(new Date(), 'yyyy-MM-dd_HHmm')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  downloadBlob(blob, `${name}_${stamp}.csv`)
  toast.success(m.kit_csv_export_csv_exported(), {
    description: m.kit_csv_export_records_in_file({ count: count }),
  })
}

/**
 * Triggers a Blob download in the browser using a temporary URL.
 * Wraps `URL.createObjectURL` + `<a download>` + revocation.
 */
export const downloadBlob = createIsomorphicFn()
  .client((blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  })
  .server((): void => {})

/** Downloads `data` as an indented `.json` file (export table and workspace). */
export function downloadJson(data: unknown, filename: string): void {
  const json = JSON.stringify(data, null, 2)
  downloadBlob(new Blob([json], { type: 'application/json' }), filename)
}
