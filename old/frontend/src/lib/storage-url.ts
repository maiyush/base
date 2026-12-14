import { apiPath, request } from '#/integrations/tanstack-query/http'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'
import type { Merge, WorkspaceFileShowResponse } from '@lowcodejs/shared'

import { search } from './list-search'

export function getStorageInlineUrl(
  storage: Pick<WorkspaceFileShowResponse, 'url'>,
): string {
  return storage.url
}

/**
 * Downloads through the endpoint instead of touching the URL that came ready: `download`
 * travels **inside** the signature (`Content-Disposition` on S3, a signed parameter
 * on the local driver), so appending it to the issued URL invalidates the
 * signature and the storage refuses with 403.
 */
export async function downloadStorage(
  storage: Pick<WorkspaceFileShowResponse, '_id'>,
): Promise<void> {
  const response = await request<{ url: string }>(
    apiPath`/files/${storage._id}/download`.concat(search({ download: true })),
  )

  // The URL comes from the API, but whoever builds it is the storage driver, whose endpoint is
  // configurable by MASTER in Settings. Navigating without checking turns
  // an S3 configuration into an arbitrary scheme; `javascript:` runs on the
  // click of whoever downloads. The scheme is the only thing that needs to be true
  // here.
  if (!isSafeHref(response.url)) {
    throw new Error(m.kit_storage_download_invalid_url())
  }

  window.location.href = response.url
}

/** A `File` rebuilt from storage carries `isUploaded`: the upload list skips its progress. */
export type FileWithUploaded = Merge<File, { isUploaded?: boolean }>

/**
 * Rebuilds a `File` from the signed `url` the payload already carries.
 *
 * Raw `fetch` on purpose, and it is the expected exception: the `url` is the browser
 * fetching **straight from storage**, outside the API; it carries no session
 * cookie, does not renew on 401 and does not speak the `HTTPError` envelope. Going through
 * `request()` would only add an `X-Workspace` header the bucket does not
 * understand.
 */
export async function storageToFile(
  storage: WorkspaceFileShowResponse,
  signal?: AbortSignal,
): Promise<FileWithUploaded> {
  const response = await fetch(storage.url, { signal })
  // `fetch` only rejects without a response: a 403 from an expired URL or a 404 from the
  // bucket became a "file" with the error body, and the next save
  // sent it back as if it were the attachment.
  if (!response.ok) {
    throw new Error(
      `Arquivo ${storage.originalName} indisponivel (${response.status})`,
    )
  }
  const blob = await response.blob()
  const file: FileWithUploaded = new File([blob], storage.originalName, {
    type: storage.mimetype,
  })
  file.isUploaded = true
  return file
}
