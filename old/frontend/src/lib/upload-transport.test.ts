// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { request } from '#/integrations/tanstack-query/http'

import {
  PartUploadError,
  isRetryablePartError,
  uploadFileMultipart,
} from './upload-transport'

vi.mock('#/integrations/tanstack-query/http', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  LONG_TIMEOUT: 120_000,
  request: vi.fn(),
}))

const requestMock = vi.mocked(request)

function calls(): Array<string> {
  return requestMock.mock.calls.map((call) => {
    const init = call[1]
    return `${init?.method ?? 'GET'} ${String(call[0])}`
  })
}

/** Answers `/files` with a session without parts: the upload goes straight to complete. */
function serve(onCreate: () => void, onComplete: () => void): void {
  requestMock.mockImplementation((path: string) => {
    if (path === '/files') {
      onCreate()
      return Promise.resolve({
        file: { _id: 'f1' },
        partSize: 1,
        partCount: 0,
        parts: [],
      })
    }
    if (path.endsWith('/complete')) {
      onComplete()
      return Promise.resolve({ _id: 's1' })
    }
    return Promise.resolve(undefined)
  })
}

describe('canceling the chunked upload in the middle of a no-return request (FE-166)', () => {
  beforeEach(() => {
    requestMock.mockReset()
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it('canceled during POST /files: deletes the pending one and does not complete', async () => {
    const controller = new AbortController()
    serve(
      () => controller.abort(),
      () => undefined,
    )

    await expect(
      uploadFileMultipart(new File(['x'], 'a.txt'), {
        signal: controller.signal,
      }),
    ).rejects.toBeDefined()

    expect(calls()).toEqual(['POST /files', 'DELETE /files/f1'])
  })

  it('canceled during complete: discards the Storage, without DELETE /files', async () => {
    const controller = new AbortController()
    const phases: Array<string> = []
    serve(
      () => undefined,
      () => controller.abort(),
    )

    await expect(
      uploadFileMultipart(new File(['x'], 'a.txt'), {
        signal: controller.signal,
        onPhase: (phase) => phases.push(phase),
      }),
    ).rejects.toBeDefined()

    expect(phases).toEqual(['initiating', 'uploading', 'completing'])
    expect(calls()).toEqual([
      'POST /files',
      'POST /files/f1/complete',
      'DELETE /storage/s1',
    ])
  })
})

/** Fake XHR: stores the `PUT` headers and answers 200 with an ETag. */
class RecordingXhr {
  static sent: Array<Record<string, string>> = []
  readonly upload = { onprogress: null }
  status = 0
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  private readonly headers: Record<string, string> = {}

  open(): void {}

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value
  }

  getResponseHeader(): string {
    return '"etag-1"'
  }

  abort(): void {}

  send(): void {
    RecordingXhr.sent.push(this.headers)
    this.status = 200
    this.onload?.()
  }
}

describe('sends the part with the signed headers (backend.md §5.4)', () => {
  beforeEach(() => {
    requestMock.mockReset()
    window.localStorage.clear()
    RecordingXhr.sent = []
    vi.stubGlobal('XMLHttpRequest', RecordingXhr)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('repeats in the PUT the Content-Type the URL signed', async () => {
    requestMock.mockImplementation((path: string) => {
      if (path === '/files') {
        return Promise.resolve({
          file: { _id: 'f1' },
          partSize: 8,
          partCount: 1,
          parts: [
            {
              partNumber: 1,
              url: 'https://bucket.example/doc.pdf',
              headers: { 'Content-Type': 'application/pdf' },
            },
          ],
        })
      }
      return Promise.resolve({ _id: 's1' })
    })

    await uploadFileMultipart(
      new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' }),
    )

    expect(RecordingXhr.sent).toEqual([{ 'Content-Type': 'application/pdf' }])
  })
})

describe('isRetryablePartError', () => {
  it('retries a network failure, which has no status', () => {
    expect(isRetryablePartError(new PartUploadError('rede'))).toBe(true)
  })

  it('retries a server error', () => {
    expect(isRetryablePartError(new PartUploadError('boom', 500))).toBe(true)
    expect(isRetryablePartError(new PartUploadError('boom', 503))).toBe(true)
  })

  it('does not retry what will fail the same way in all three attempts', () => {
    // An expired signature and a rejected payload do not get better by waiting.
    expect(isRetryablePartError(new PartUploadError('expirada', 403))).toBe(
      false,
    )
    expect(isRetryablePartError(new PartUploadError('torto', 400))).toBe(false)
    // Missing ETag and misconfigured CORS: the response was even 200.
    expect(isRetryablePartError(new PartUploadError('sem etag', 200))).toBe(
      false,
    )
  })

  it('does not retry a cancellation', () => {
    const aborted = new DOMException('Upload cancelado', 'AbortError')

    expect(isRetryablePartError(aborted)).toBe(false)
  })
})
