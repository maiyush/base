import * as React from 'react'
import { toast } from 'sonner'

import { progressPercent } from '#/lib/progress'
import { storageToFile } from '#/lib/storage-url'
import type {
  MultipartUploadOptions,
  UploadPhase,
} from '#/lib/upload-transport'
import { abortFileMultipart, uploadFileMultipart } from '#/lib/upload-transport'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

type UploadInput = {
  file: File
  staticName?: string
  onProgress?: (percent: number) => void
}

type UploadEntry = {
  controller: AbortController
  staticName?: string
  phase: UploadPhase
}

/**
 * Stops the upload: aborts the XHR and, if the parts were already uploading, discards the
 * multipart at the destination. Outside `uploading` there is a create or a complete in
 * flight, and the upload undoes what it leaves when it responds; the `DELETE
 * /files/:id` here raced against the complete and got 404 (FE-166, ROW-11).
 */
function abortEntry(file: File, entry: UploadEntry): void {
  entry.controller.abort()
  if (entry.phase !== 'uploading') return
  void abortFileMultipart(file, undefined, entry.staticName)
}

export type UseMultipartUpload = {
  upload: (input: UploadInput) => Promise<WorkspaceFileShowResponse>
  cancel: (file: File) => void
  cancelAll: () => void
}

/**
 * React shell of the chunked upload: keeps one `AbortController` per file, so
 * that canceling and unmounting the component stop the upload instead of leaving the
 * requests running loose.
 *
 * The slicing, resuming and completing logic lives in `lib/multipart-upload`; here
 * only lives what depends on the component lifecycle.
 */
export function useMultipartUpload(
  options: Pick<MultipartUploadOptions, 'concurrency'> = {},
): UseMultipartUpload {
  // The `staticName` goes along: the resume key includes it, and canceling without
  // it looked for the upload under the wrong key.
  const controllers = React.useRef(new Map<File, UploadEntry>())

  const cancel = (file: File): void => {
    const entry = controllers.current.get(file)
    if (!entry) return

    controllers.current.delete(file)
    abortEntry(file, entry)
  }

  const cancelAll = (): void => {
    controllers.current.forEach((_, file) => cancel(file))
  }

  React.useEffect(() => {
    const active = controllers.current
    return (): void => {
      // Aborting only the XHR would leave the multipart open at the destination: a paid part on
      // S3 and `.part` files piling up on disk with the local driver. Unmounting the screen is
      // giving up on the upload, so the server also needs to know.
      active.forEach((entry, file) => abortEntry(file, entry))
      active.clear()
    }
  }, [])

  const upload = async (
    input: UploadInput,
  ): Promise<WorkspaceFileShowResponse> => {
    const controller = new AbortController()
    const entry: UploadEntry = {
      controller,
      staticName: input.staticName,
      phase: 'initiating',
    }
    controllers.current.set(input.file, entry)

    const pending = uploadFileMultipart(input.file, {
      concurrency: options.concurrency,
      staticName: input.staticName,
      signal: controller.signal,
      onPhase: (phase): void => {
        entry.phase = phase
      },
      onProgress: (loaded, total): void => {
        if (!input.onProgress) return
        if (total === 0) return
        input.onProgress(progressPercent(loaded, total))
      },
    })

    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    // The upload leaves the map on error and on success.
    let storage: WorkspaceFileShowResponse
    try {
      storage = await pending
    } catch (error) {
      controllers.current.delete(input.file)
      throw error
    }
    controllers.current.delete(input.file)
    return storage
  }

  return { upload, cancel, cancelAll }
}

/**
 * The already saved files downloaded as `File`, once on mount, so the
 * upload lists what exists and allows removing it. Nothing to download (no `storages`,
 * or `skip` because the form already has files) does nothing. Unmounting midway
 * (dialog closed, record switch) aborts the downloads. Returns whether it is still
 * downloading.
 *
 * It was the same effect in the record file field and in `FieldFileUpload`.
 */
export function useStorageFiles(
  storages: Array<WorkspaceFileShowResponse>,
  skip: boolean,
  onLoad: (files: Array<File>) => void,
): boolean {
  // Starts loading when there is something to download: the effect only turns it off, after
  // the downloads respond (no synchronous `setState` in the effect,
  // react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-effect).
  const [isLoading, setIsLoading] = React.useState(
    () => storages.length > 0 && !skip,
  )

  // Only on mount, on purpose: `storages`/`skip`/`onLoad` change when the
  // upload itself touches the form, and downloading again there would duplicate the list. That is why the
  // effect event reads the mount values without entering the effect deps.
  const loadSaved = React.useEffectEvent(
    async (signal: AbortSignal): Promise<void> => {
      if (storages.length === 0 || skip) return
      try {
        const files = await Promise.all(
          storages.map((storage) => storageToFile(storage, signal)),
        )
        if (!signal.aborted) onLoad(files)
      } catch {
        if (!signal.aborted) toast.error(m.layout_load_data_error())
      } finally {
        if (!signal.aborted) setIsLoading(false)
      }
    },
  )

  React.useEffect(() => {
    const controller = new AbortController()
    void loadSaved(controller.signal)
    return (): void => controller.abort()
  }, [])

  return isLoading
}
