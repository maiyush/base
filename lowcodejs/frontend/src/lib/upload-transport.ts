import {
  LONG_TIMEOUT,
  apiPath,
  isAbortError,
  request,
} from '#/integrations/tanstack-query/http'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import { runPool, sliceOf } from './chunking'
import { clearResume, readResume, writeResume } from './upload-resume'

/**
 * Chunked file upload straight to storage.
 *
 * The binary never goes through the API: the server returns a signed URL per
 * part and the browser does a `PUT` on each one. That is what allows a
 * large file (the server payload limit no longer applies), real progress and,
 * above all, resuming: a part that was already uploaded is not uploaded again.
 */

export type PresignedPart = {
  partNumber: number
  url: string
  /**
   * Headers the `PUT` repeats with the exact value: they are in the
   * signature, and the target refuses a differing upload with 403.
   */
  headers: Record<string, string>
}

export type UploadedPart = {
  partNumber: number
  eTag: string
  size: number
}

type CreateResponse = {
  file: WorkspaceFileShowResponse
  uploadId: string | null
  partSize: number
  partCount: number
  parts: Array<PresignedPart>
}

type PartsResponse = {
  uploadId: string | null
  partSize: number
  partCount: number
  uploaded: Array<UploadedPart>
  parts: Array<PresignedPart>
}

export type MultipartUploadOptions = {
  /** Parts in flight at the same time. More than that usually just fights for bandwidth. */
  concurrency?: number
  /** Fixed name, for what overwrites instead of accumulating (logo, icon). */
  staticName?: string
  signal?: AbortSignal
  /** `loaded` and `total` in bytes. */
  onProgress?: (loaded: number, total: number) => void
  /**
   * The upload phase. Whoever cancels needs it: only in the `uploading` phase does the
   * outside `DELETE /files/:id` apply. In the others there is a no-return request in
   * flight (create or complete), and the one undoing what it left is the upload itself,
   * when it responds (FE-166).
   */
  onPhase?: (phase: UploadPhase) => void
}

export type UploadPhase = 'initiating' | 'uploading' | 'completing'

function abortReason(signal: AbortSignal): unknown {
  return (
    signal.reason ?? new DOMException(m.kit_upload_cancelled(), 'AbortError')
  )
}

const DEFAULT_CONCURRENCY = 4
const MAX_PART_ATTEMPTS = 3

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Failure of a part with the status the destination returned. A missing `status` is a
 * network failure, the only one where the XHR never gets a response.
 */
export class PartUploadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'PartUploadError'
  }

  /** The part failure inside what the retry caught, or `null` (`HTTPError.from`). */
  static from(error: unknown): PartUploadError | null {
    if (error instanceof PartUploadError) return error
    return null
  }
}

/** A part to send: the file chunk and its signed URL. */
type PartInput = {
  url: string
  headers: Record<string, string>
  body: Blob
  signal?: AbortSignal
  onProgress: (loaded: number) => void
}

/**
 * `fetch` does not expose upload progress, only download. Hence XHR, which is
 * the only way in the browser to know how many bytes of a part have gone out.
 */
function putPart(input: PartInput): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()

    function abort(): void {
      xhr.abort()
    }

    xhr.open('PUT', input.url, true)
    // The server says what went into the signature (the type, on S3); the
    // browser writes the size from the body on its own.
    Object.entries(input.headers).forEach(([name, value]) => {
      xhr.setRequestHeader(name, value)
    })

    xhr.upload.onprogress = (event): void => {
      input.onProgress(event.loaded)
    }

    xhr.onload = (): void => {
      input.signal?.removeEventListener('abort', abort)

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new PartUploadError(
            `Falha ao enviar a parte (HTTP ${xhr.status})`,
            xhr.status,
          ),
        )
        return
      }

      // The `ETag` only reaches JavaScript if the responder exposes it. There are two
      // possible destinations, and each has its own place: with the s3 driver the part goes
      // straight to the bucket, and its `ExposeHeaders: ["ETag"]` rules; with the
      // local driver the part goes to the API itself, and the CORS
      // `exposedHeaders` in `backend/start/kernel.ts` rules. Without it the whole upload
      // goes up, complete is never called and nothing is attached; hence the message
      // pointing to both places.
      const eTag = xhr.getResponseHeader('ETag')
      if (!eTag) {
        reject(new PartUploadError(m.kit_upload_missing_etag(), xhr.status))
        return
      }

      resolve(eTag.replaceAll('"', ''))
    }

    xhr.onerror = (): void => {
      input.signal?.removeEventListener('abort', abort)
      reject(new PartUploadError(m.kit_upload_part_network_error()))
    }

    xhr.onabort = (): void => {
      input.signal?.removeEventListener('abort', abort)
      reject(new DOMException(m.kit_upload_cancelled(), 'AbortError'))
    }

    input.signal?.addEventListener('abort', abort, { once: true })

    xhr.send(input.body)
  })
}

/**
 * Retrying only helps with what is transient: network drop and server error. An
 * expired signature (403), a rejected payload (400) or an `ETag` CORS
 * does not expose fail the same way in all three attempts, and still cost two seconds of
 * backoff before saying what was already known.
 */
export function isRetryablePartError(error: unknown): boolean {
  // A cancellation is not a transient failure: retrying would ignore the intent.
  if (isAbortError(error)) return false
  const partError = PartUploadError.from(error)
  if (!partError) return false
  if (partError.status === undefined) return true

  return partError.status >= 500
}

async function putPartWithRetry(input: PartInput): Promise<string> {
  let lastError: unknown = null

  for (let attempt = 1; attempt <= MAX_PART_ATTEMPTS; attempt += 1) {
    try {
      return await putPart(input)
    } catch (error) {
      if (!isRetryablePartError(error)) throw error

      lastError = error
      if (attempt < MAX_PART_ATTEMPTS) await delay(attempt * 1000)
    }
  }

  throw lastError
}

/** Resumes the registered upload, or `null` if it no longer exists on the server. */
async function resumeSession(
  file: File,
  staticName?: string,
): Promise<{ fileId: string; session: PartsResponse } | null> {
  const saved = readResume(file, staticName)
  if (!saved) return null

  try {
    const session = await request<PartsResponse>(
      apiPath`/files/${saved.fileId}/parts`,
    )
    return { fileId: saved.fileId, session }
  } catch {
    // Expired, aborted or another account's upload: start clean.
    clearResume(file, staticName)
    return null
  }
}

type UploadSession = {
  fileId: string
  partSize: number
  partCount: number
  /** Only the missing parts: the server omits the ones the destination already has. */
  presigned: Array<PresignedPart>
  uploaded: Array<UploadedPart>
}

async function startOrResume(
  file: File,
  options: MultipartUploadOptions,
): Promise<UploadSession> {
  const resumed = await resumeSession(file, options.staticName)

  if (resumed) {
    return {
      fileId: resumed.fileId,
      partSize: resumed.session.partSize,
      partCount: resumed.session.partCount,
      presigned: resumed.session.parts,
      uploaded: resumed.session.uploaded,
    }
  }

  const response = await request<CreateResponse>('/files', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      ...(options.staticName && { staticName: options.staticName }),
    }),
  })

  writeResume(file, { fileId: response.file._id }, options.staticName)

  return {
    fileId: response.file._id,
    partSize: response.partSize,
    partCount: response.partCount,
    presigned: response.parts,
    uploaded: [],
  }
}

export async function uploadFileMultipart(
  file: File,
  options: MultipartUploadOptions = {},
): Promise<WorkspaceFileShowResponse> {
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY

  options.onPhase?.('initiating')
  const { fileId, partSize, partCount, presigned, uploaded } =
    await startOrResume(file, options)

  // Canceled while `POST /files` (or the resume) was in flight: the
  // pending record already exists, and only here is its id known.
  if (options.signal?.aborted) {
    await abortFileMultipart(file, fileId, options.staticName)
    throw abortReason(options.signal)
  }
  options.onPhase?.('uploading')

  // Bytes per part, to add the progress of the in-flight parts to that of the ones
  // already finished.
  const progressByPart = new Map<number, number>()
  uploaded.forEach((part) => progressByPart.set(part.partNumber, part.size))

  function reportProgress(): void {
    if (!options.onProgress) return

    let loaded = 0
    progressByPart.forEach((value) => {
      loaded += value
    })

    options.onProgress(Math.min(loaded, file.size), file.size)
  }

  reportProgress()

  const collected = new Map<number, string>()
  uploaded.forEach((part) => collected.set(part.partNumber, part.eTag))

  await runPool(presigned, concurrency, async (part, poolSignal) => {
    const body = sliceOf(file, part.partNumber, partSize)

    let signal = poolSignal
    if (options.signal) signal = AbortSignal.any([options.signal, poolSignal])

    const eTag = await putPartWithRetry({
      url: part.url,
      headers: part.headers,
      body,
      signal,
      onProgress: (loaded) => {
        progressByPart.set(part.partNumber, loaded)
        reportProgress()
      },
    })

    progressByPart.set(part.partNumber, body.size)
    collected.set(part.partNumber, eTag)
    reportProgress()
  })

  const parts = Array.from({ length: partCount }, (_, index) => index + 1).map(
    (partNumber) => ({
      partNumber,
      eTag: collected.get(partNumber) ?? '',
    }),
  )

  options.signal?.throwIfAborted()
  options.onPhase?.('completing')
  const completed = await request<WorkspaceFileShowResponse>(
    apiPath`/files/${fileId}/complete`,
    // On S3 complete joins the parts at the destination, and on a large file that
    // exceeds the default 15 s: the whole upload finished and the screen showed an error.
    { method: 'POST', body: JSON.stringify({ parts }), timeout: LONG_TIMEOUT },
  )

  clearResume(file, options.staticName)

  // Canceled with complete in flight: the server already finished and the pending one became
  // a `Storage`. `DELETE /files/:id` answered 404 ("Upload nao encontrado") and
  // the file was orphaned; whoever knows the id discards it, here.
  if (options.signal?.aborted) {
    try {
      await request<void>(apiPath`/storage/${completed._id}`, {
        method: 'DELETE',
      })
    } catch {
      // Best effort, like `abortFileMultipart`.
    }
    throw abortReason(options.signal)
  }
  options.onProgress?.(file.size, file.size)

  return completed
}

/** Aborts the upload on the server and forgets the saved progress. */
export async function abortFileMultipart(
  file: File,
  fileId?: string,
  staticName?: string,
): Promise<void> {
  let target = fileId
  if (!target) target = readResume(file, staticName)?.fileId

  clearResume(file, staticName)
  if (!target) return

  try {
    await request<void>(apiPath`/files/${target}`, {
      method: 'DELETE',
    })
  } catch {
    // Best effort: the pending record is cleaned up by the server anyway.
  }
}
