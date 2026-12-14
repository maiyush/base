import { PaperclipIcon, UploadIcon, XIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { truncateText } from '#/components/common/truncated-text'
import { useUploadingContext } from '#/components/common/uploading-context'
import { Button } from '#/components/ui/button'
import { useMultipartUpload } from '#/hooks/use-multipart-upload'
import {
  caughtError,
  caughtMessage,
  isAbortError,
} from '#/integrations/tanstack-query/http'
import { useStorageDeleteMutation } from '#/integrations/tanstack-query/mutations/storage'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { formatFileSize } from '#/lib/br-number'
import { cn } from '#/lib/cn'
import { handleApiError } from '#/lib/handle-api-error'
import type { FileWithUploaded } from '#/lib/storage-url'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import type { FileUploadProps } from './file-upload'
import {
  FileUpload,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadItemProgress,
  FileUploadList,
  FileUploadTrigger,
} from './file-upload'

type FileUploadWithStorageProps = {
  /** Goes to the "escolha o arquivo" button: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value: Array<FileWithUploaded>
  readonly onValueChange: (files: Array<File>) => void
  readonly onStorageChange: (storages: Array<WorkspaceFileShowResponse>) => void
  readonly initialStorages?: ReadonlyArray<WorkspaceFileShowResponse>
  readonly onUploadingChange?: (isUploading: boolean) => void
  readonly accept?: string
  readonly maxFiles?: number
  readonly maxSize?: number
  readonly className?: string
  readonly placeholder?: string
  readonly defaultValue?: Array<File>
  readonly shouldDeleteFromStorage?: boolean
  readonly compact?: boolean
  readonly staticName?: string
  /** Accessible name of the upload area; without it the reader announces the generic one. */
  readonly label?: string
}

function dedupeStorages(
  storages: Array<WorkspaceFileShowResponse>,
): Array<WorkspaceFileShowResponse> {
  const map = new Map<string, WorkspaceFileShowResponse>()
  storages.forEach((storage) => {
    if (!storage?._id) return
    if (!map.has(storage._id)) map.set(storage._id, storage)
  })
  return Array.from(map.values())
}

// React Compiler 1.0 does not compile this component (try without catch;
// measured with the compiler logger): the manual `useMemo`/`useCallback` stays
// (_standards/frontend.md §9.1).
export function FileUploadWithStorage({
  value,
  onValueChange,
  onStorageChange,
  initialStorages = [],
  onUploadingChange,
  accept,
  maxFiles = 1,
  maxSize,
  className,
  placeholder = m.kit_file_upload_with_storage_drag_drop_choose_file(),
  defaultValue,
  shouldDeleteFromStorage = true,
  compact = false,
  staticName,
  label,
  id,
}: FileUploadWithStorageProps): React.JSX.Element {
  // Without an explicit `maxSize` the limit configured in /settings applies
  // (`FILE_UPLOAD_MAX_SIZE`, the same one `POST /files` checks on the server).
  // The 5MB default was hardcoded here, so the call sites that do not pass the
  // prop (kanban and forum) ignored the setting and capped at 5MB.
  const setting = useQuery(settingQueryOptions())
  const resolvedMaxSize =
    maxSize ?? setting.data?.FILE_UPLOAD_MAX_SIZE ?? 5 * 1024 * 1024

  const [storageFiles, setStorageFiles] = React.useState<
    Map<File, WorkspaceFileShowResponse>
  >(new Map())
  const [isProcessing, setIsProcessing] = React.useState(false)
  const [seededInitialStorages, setSeededInitialStorages] =
    React.useState(false)

  const onStorageChangeRef = React.useRef(onStorageChange)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    onStorageChangeRef.current = onStorageChange
  })

  const multipart = useMultipartUpload()

  // Changes the map and notifies the screen with the new list. Through
  // `queueMicrotask`: `onStorageChange` triggers the caller's setState, and
  // this is still render.
  const changeStorageFiles = React.useCallback(
    (change: (next: Map<File, WorkspaceFileShowResponse>) => void) => {
      setStorageFiles((prevStorageFiles) => {
        const next = new Map(prevStorageFiles)
        change(next)

        const storages = dedupeStorages(Array.from(next.values()))
        queueMicrotask(() => onStorageChangeRef.current(storages))

        return next
      })
    },
    [],
  )

  const registerStorage = React.useCallback(
    (file: File, storage: WorkspaceFileShowResponse) => {
      changeStorageFiles((next) => next.set(file, storage))
    },
    [changeStorageFiles],
  )

  /**
   * Removes the file from the screen. Separate from `onSuccess` because it also
   * runs when `shouldDeleteFromStorage` is false: then the binary stays in storage
   * (another record still references it) and only this screen's link is dropped.
   * The screen decides **whether** storage deletes (`handleRemoveFile`); the
   * contract hook only knows how to delete.
   */
  const forgetStorage = React.useCallback(
    (storageId: string): void => {
      let fileToRemove: File | null = null

      for (const [file, storage] of storageFiles.entries()) {
        if (storage._id === storageId) {
          fileToRemove = file
          break
        }
      }

      if (fileToRemove) {
        const removed = fileToRemove
        changeStorageFiles((next) => next.delete(removed))

        const updatedFiles = value.filter((f) => f !== fileToRemove)
        onValueChange(updatedFiles)
      } else {
        const remainingStorages = Array.from(storageFiles.values()).filter(
          (storage) => storage._id !== storageId,
        )
        onStorageChange(dedupeStorages(remainingStorages))
      }
    },
    [changeStorageFiles, onStorageChange, onValueChange, storageFiles, value],
  )

  const remove = useStorageDeleteMutation({
    onError(error) {
      handleApiError(error, {
        context: m.feedback_file_upload_with_storage_error_removing_file(),
      })
    },
    onSuccess(_data, { storageId }) {
      forgetStorage(storageId)
    },
  })

  const isPending = isProcessing || remove.status === 'pending'

  const uploadingCtx = useUploadingContext()
  const uploadId = React.useId()

  React.useEffect(() => {
    if (!uploadingCtx) return

    if (isPending) {
      uploadingCtx.registerUpload(uploadId)
    } else {
      uploadingCtx.unregisterUpload(uploadId)
    }

    return (): void => {
      uploadingCtx.unregisterUpload(uploadId)
    }
  }, [isPending, uploadingCtx, uploadId])

  React.useEffect(() => {
    onUploadingChange?.(isPending)
  }, [isPending, onUploadingChange])

  // Seeds the already saved files once, when `initialStorages` arrives: in
  // render itself, without an effect ("adjusting state when a prop changes",
  // react.dev/learn/you-might-not-need-an-effect).
  if (
    !seededInitialStorages &&
    initialStorages.length > 0 &&
    value.length > 0
  ) {
    setSeededInitialStorages(true)
    setStorageFiles((prevStorageFiles) => {
      const nextStorageFiles = new Map(prevStorageFiles)
      const uploadedFiles = value.filter((file) => Boolean(file.isUploaded))

      initialStorages.forEach((storage, index) => {
        const file = uploadedFiles[index]
        if (!file) return
        if (nextStorageFiles.has(file)) return
        nextStorageFiles.set(file, storage)
      })

      return nextStorageFiles
    })
  }

  const onUpload: NonNullable<FileUploadProps['onUpload']> = React.useCallback(
    async (files, { onProgress, onSuccess, onError }) => {
      setIsProcessing(true)

      try {
        // One file at a time: each one already splits into parallel parts, and
        // stacking both parallelisms would only make the bars fight for bandwidth.
        for (const file of files) {
          try {
            const storage = await multipart.upload({
              file,
              staticName,
              onProgress: (percent) => onProgress(file, percent),
            })

            registerStorage(file, storage)
            onProgress(file, 100)
            onSuccess(file)
          } catch (error) {
            if (isAbortError(error)) continue

            onError(file, caughtError(error, m.kit_file_upload_failed()))

            const description = caughtMessage(
              error,
              m.kit_file_upload_failed_description(),
            )

            toast.error(m.kit_file_upload_with_storage_upload_failed(), {
              description,
            })
          }
        }
      } finally {
        setIsProcessing(false)
      }
    },
    [multipart, registerStorage, staticName],
  )

  // `FileUpload` already rejects in PT-BR; the translation by string
  // comparison that lived here broke on the first text change there.
  const onFileReject = React.useCallback((file: File, message: string) => {
    toast.error(message, {
      description: m.kit_file_upload_with_storage_rejected({
        value: truncateText(file.name, 20),
      }),
    })
  }, [])

  const onFileValidate = React.useCallback(
    (file: File) => {
      const isDuplicate = value.some(
        (existingFile) => existingFile.name === file.name,
      )
      if (isDuplicate) {
        return m.kit_file_upload_duplicate_name()
      }
      return null
    },
    [value],
  )

  const findStorageForFile = React.useCallback(
    (file: File): WorkspaceFileShowResponse | undefined => {
      const direct = storageFiles.get(file)
      if (direct) return direct

      for (const [mapFile, storage] of storageFiles.entries()) {
        if (mapFile.name === file.name && mapFile.size === file.size) {
          return storage
        }
      }

      return undefined
    },
    [storageFiles],
  )

  const handleRemoveFile = React.useCallback(
    (file: File) => {
      const storage = findStorageForFile(file)

      // Deleting from storage right away only applies to what was uploaded in this
      // edit and does not belong to anyone yet. What was already saved on the record
      // (`initialStorages`) only leaves the screen: deleted here, before saving,
      // canceling the edit left the record pointing to a file that no longer
      // exists. `shouldDeleteFromStorage` false still means "never deletes":
      // whoever references it is another record.
      const alreadySaved = Boolean(
        storage && initialStorages.some((item) => item._id === storage._id),
      )
      if (storage && shouldDeleteFromStorage && !alreadySaved) {
        remove.mutate({ storageId: storage._id })
      }

      if (storage && (!shouldDeleteFromStorage || alreadySaved)) {
        forgetStorage(storage._id)
      }

      if (!storage) {
        // Without storage the upload either never started or is still in flight:
        // cancel aborts the parts and discards the multipart open at the destination.
        multipart.cancel(file)

        const updatedFiles = value.filter((f) => f !== file)
        onValueChange(updatedFiles)
      }
    },
    [
      findStorageForFile,
      value,
      onValueChange,
      remove,
      multipart,
      initialStorages,
      shouldDeleteFromStorage,
      forgetStorage,
    ],
  )

  let triggerButtonSize: 'icon-xs' | 'sm' = 'sm'
  // Only the compact one is icon-only; in the other the "escolha o arquivo"
  // text is already the name, and the fixed `aria-label` hid the field label
  // (`htmlFor`).
  let triggerAriaLabel: string | undefined = undefined
  if (compact) {
    triggerButtonSize = 'icon-xs'
    triggerAriaLabel = m.kit_file_upload_attach()
  }

  return (
    <FileUpload
      data-slot="file-upload-with-storage"
      data-testid="file-upload-with-storage"
      value={value}
      onValueChange={onValueChange}
      onUpload={onUpload}
      onFileReject={onFileReject}
      onFileValidate={onFileValidate}
      accept={accept}
      maxFiles={maxFiles}
      maxSize={resolvedMaxSize}
      className={className}
      multiple={maxFiles > 1}
      defaultValue={defaultValue}
      label={label}
    >
      <FileUploadDropzone
        className={cn(
          'flex-row flex-wrap border-dotted text-center',
          compact && 'gap-1 py-2 text-xs',
          !compact && 'gap-2',
        )}
      >
        <UploadIcon className={cn(compact && 'size-3', !compact && 'size-4')} />
        {!compact && placeholder}
        <FileUploadTrigger
          render={
            <Button
              id={id}
              variant="link"
              size={triggerButtonSize}
              className="p-0 cursor-pointer"
              aria-label={triggerAriaLabel}
            />
          }
          disabled={isPending}
        >
          {compact && <PaperclipIcon />}
          {!compact && m.kit_file_upload_with_storage_choose_file()}
        </FileUploadTrigger>
        {!compact && (
          <span className="w-full text-xs text-muted-foreground">
            {m.kit_file_upload_with_storage_maximum_size_mb({
              value: Math.round(resolvedMaxSize / (1024 * 1024)),
            })}
          </span>
        )}
      </FileUploadDropzone>
      <FileUploadList>
        {value.map((file, index) => {
          const storage = findStorageForFile(file)
          const displayName = file.name
          // `Math.round(size / 1024)` gave "0 KB" for a small file. The size of the
          // stored file comes from storage: the `File` built from it may be empty.
          const displaySize = formatFileSize(storage?.size || file.size)

          return (
            <FileUploadItem
              key={index}
              value={file}
              className="flex-col"
            >
              <div className="flex w-full items-center gap-2">
                <FileUploadItemPreview />
                {storage && (
                  <div className="flex min-w-0 flex-1 flex-col">
                    <a
                      href={storage.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={m.kit_file_upload_with_storage_open_new_tab_right_click(
                        { displayName },
                      )}
                      className="truncate font-medium text-sm text-link hover:text-link/80 underline"
                    >
                      {displayName}
                    </a>
                    <span className="truncate text-muted-foreground text-xs">
                      {displaySize}
                    </span>
                  </div>
                )}
                {!storage && <FileUploadItemMetadata />}
                <FileUploadItemDelete
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={m.kit_file_upload_with_storage_remove({
                        displayName,
                      })}
                      onClick={() => handleRemoveFile(file)}
                    />
                  }
                >
                  <XIcon />
                </FileUploadItemDelete>
              </div>
              {!file.isUploaded && <FileUploadItemProgress />}
            </FileUploadItem>
          )
        })}
      </FileUploadList>
    </FileUpload>
  )
}
