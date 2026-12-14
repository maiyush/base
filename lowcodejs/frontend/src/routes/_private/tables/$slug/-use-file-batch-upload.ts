import React from 'react'

import { useMultipartUpload } from '#/hooks/use-multipart-upload'
import { caughtMessage } from '#/integrations/tanstack-query/http'
import { m } from '#/paraglide/messages.js'

export type UploadSlot = {
  /** Stable row key, also used as the React `key`. */
  readonly key: string
  readonly file: File
  /** 0 a 100. */
  readonly percent: number
  /** Filled when the upload ends. */
  readonly storage: string | null
  readonly error: string | null
}

/**
 * The key that matches a form row with its upload slot.
 *
 * **Exported on purpose.** It is the only join between `entries.fields` and
 * `upload.slots`; writing it twice and the two diverging breaks neither the build
 * nor a test — the bars disappear, the sizes become 0, `storage` is never saved
 * and the commit uploads entries without a file.
 */
export function fileBatchSlotKey(file: File, index: number): string {
  return `${index}:${file.name}:${file.size}:${file.lastModified}`
}

/**
 * Uploads the loose files through the existing multipart upload.
 *
 * **One at a time, not in parallel.** It is the same decision as
 * `FileUploadWithStorage`: each file already splits into parallel parts, and
 * stacking both parallelizations only makes the bars fight for bandwidth.
 *
 * `useMultipartUpload` aborts each in-flight `AbortController` **and** discards the
 * multipart at the destination on unmount — but only what is *in flight*. What already
 * completed became a Storage document, and whoever discards it is the caller (see
 * `storagesToDiscard`).
 */
export function useFileBatchUpload(
  files: ReadonlyArray<File>,
  /**
   * Only uploads after "Criar". Uploading on open wrote to storage
   * files the person had not even decided to send.
   */
  started: boolean,
  /**
   * Rejection reason of the file before uploading (type or size). The rejected
   * file never uploads and already shows with the error, before "Criar".
   */
  rejectionOf: (file: File) => string | null = (): null => null,
): {
  slots: Array<UploadSlot>
  isUploading: boolean
  /** Every file that stays in the batch already became Storage. */
  allStored: boolean
  hasFailure: boolean
  /** Removes the row from the batch: it neither uploads nor locks the button. */
  dropSlot: (key: string) => void
  /** The Storages already saved, for the caller to discard if it gives up. */
  storagesToDiscard: () => Array<string>
} {
  const multipart = useMultipartUpload()

  const rejectionRef = React.useRef(rejectionOf)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    rejectionRef.current = rejectionOf
  })

  // The hook returns a new literal object on every render, so it **cannot**
  // go into the effect deps: it would loop. The ref is what stabilizes it.
  const multipartRef = React.useRef(multipart)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    multipartRef.current = multipart
  })

  const [slots, setSlots] = React.useState<Array<UploadSlot>>(() =>
    files.map((file, index) => ({
      key: fileBatchSlotKey(file, index),
      file,
      percent: 0,
      storage: null,
      error: null,
    })),
  )

  // Rows the user removed. Their in-flight upload is aborted on unmount;
  // what matters here is that they stop counting for `isUploading` and
  // `hasFailure`, otherwise removing the row that failed does not unlock the button.
  const [dropped, setDropped] = React.useState<Set<string>>(new Set())

  const dropSlot = (key: string): void => {
    setDropped((prev) => new Set(prev).add(key))
  }

  React.useEffect((): (() => void) => {
    if (!started) return (): void => undefined
    if (files.length === 0) return (): void => undefined

    let unmounted = false

    const patchSlot = (key: string, patch: Partial<UploadSlot>): void => {
      setSlots((prev) =>
        prev.map((slot) => {
          if (slot.key !== key) return slot
          return { ...slot, ...patch }
        }),
      )
    }

    async function run(): Promise<void> {
      for (const [index, file] of files.entries()) {
        if (unmounted) return

        const key = fileBatchSlotKey(file, index)
        if (rejectionRef.current(file)) continue

        try {
          const storage = await multipartRef.current.upload({
            file,
            onProgress: (percent) => patchSlot(key, { percent }),
          })

          patchSlot(key, { percent: 100, storage: storage._id })
        } catch (error) {
          const reason = caughtMessage(error, m.rows_file_batch_send_failed())

          patchSlot(key, { error: reason })
        }
      }
    }

    void run()

    return (): void => {
      unmounted = true
    }
    // `files` is stable: it comes from a state that only changes together with the dialog
    // `key`, which remounts this whole component. `started` only becomes `true`
    // once.
  }, [files, started])

  // The rejection is derived, not stored in the state: the rules come from the Setting,
  // which may arrive after the batch opens.
  const checked = slots.map((slot): UploadSlot => {
    if (slot.error || slot.storage) return slot
    const rejection = rejectionOf(slot.file)
    if (!rejection) return slot
    return { ...slot, error: rejection }
  })

  const active = checked.filter((slot) => !dropped.has(slot.key))

  const isUploading =
    started && active.some((slot) => !slot.storage && !slot.error)
  const allStored = active.every((slot) => Boolean(slot.storage))
  const hasFailure = active.some((slot) => slot.error)

  const storagesToDiscard = (): Array<string> => {
    const ids: Array<string> = []
    for (const slot of slots) {
      if (slot.storage) ids.push(slot.storage)
    }
    return ids
  }

  return {
    slots: checked,
    isUploading,
    allStored,
    hasFailure,
    dropSlot,
    storagesToDiscard,
  }
}
