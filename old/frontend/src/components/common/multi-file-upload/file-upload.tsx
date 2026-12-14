import { useRender } from '@base-ui/react/use-render'
import * as React from 'react'

import { caughtMessage } from '#/integrations/tanstack-query/http'
import { cn } from '#/lib/cn'
import { targetHTMLElement, targetNode } from '#/lib/dom-target'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import {
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadItemProgress,
} from './file-upload-item'
import {
  FileUploadContext,
  StoreContext,
  createStore,
  matchesAccept,
  useFileUploadContext,
  useLazyRef,
  useStore,
  useStoreContext,
} from './file-upload-store'
import type {
  Direction,
  FileState,
  FileUploadContextValue,
} from './file-upload-store'

const DROPZONE_NAME = 'FileUploadDropzone'
const TRIGGER_NAME = 'FileUploadTrigger'
const LIST_NAME = 'FileUploadList'
const CLEAR_NAME = 'FileUploadClear'

type FileUploadRootProps = Merge<
  Omit<React.ComponentProps<'div'>, 'defaultValue' | 'onChange'>,
  {
    readonly value?: Array<File>
    readonly defaultValue?: Array<File>
    readonly onValueChange?: (files: Array<File>) => void
    readonly onAccept?: (files: Array<File>) => void
    readonly onFileAccept?: (file: File) => void
    readonly onFileReject?: (file: File, message: string) => void
    readonly onFileValidate?: (file: File) => string | null | undefined
    readonly onUpload?: (
      files: Array<File>,
      options: {
        readonly onProgress: (file: File, progress: number) => void
        readonly onSuccess: (file: File) => void
        readonly onError: (file: File, error: Error) => void
      },
    ) => Promise<void> | void
    readonly accept?: string
    readonly maxFiles?: number
    readonly maxSize?: number
    readonly dir?: Direction
    readonly label?: string
    readonly name?: string
    readonly disabled?: boolean
    readonly invalid?: boolean
    readonly multiple?: boolean
    readonly required?: boolean
  }
>

// React Compiler 1.0 does not compile this component (conditional expression inside try/catch; measured
// with the compiler logger): the manual `useMemo`/`useCallback` stays
// (_standards/frontend.md §9.1).
function FileUploadRoot(props: FileUploadRootProps): React.JSX.Element {
  const {
    value,
    defaultValue,
    onValueChange,
    onAccept,
    onFileAccept,
    onFileReject,
    onFileValidate,
    onUpload,
    accept,
    maxFiles,
    maxSize,
    dir: dirProp,
    label,
    name,
    disabled = false,
    invalid = false,
    multiple = false,
    required = false,
    children,
    className,
    ...rootProps
  } = props

  const inputId = React.useId()
  const dropzoneId = React.useId()
  const listId = React.useId()
  const labelId = React.useId()

  const dir = dirProp ?? 'ltr'
  const listeners = useLazyRef(() => new Set<() => void>()).current
  const files = useLazyRef<Map<File, FileState>>(() => new Map()).current
  const urlCache = useLazyRef(() => new WeakMap<File, string>()).current
  const inputRef = React.useRef<HTMLInputElement>(null)
  const isControlled = value !== undefined

  const store = React.useMemo(
    () => createStore(listeners, files, urlCache, invalid, onValueChange),
    [listeners, files, invalid, onValueChange, urlCache],
  )

  const storeRef = React.useRef(store)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    storeRef.current = store
  })

  const acceptTypes = React.useMemo(
    () => accept?.split(',').map((t) => t.trim()) ?? null,
    [accept],
  )

  const onProgress = useLazyRef(() => {
    // One dispatch per frame, with the last value of each file. Discarding the
    // call that arrived with a pending frame lost exactly the final one (100%),
    // and the frame applied the first value (0%).
    let frame = 0
    const pending = new Map<File, number>()
    return (file: File, progress: number): void => {
      pending.set(file, Math.min(Math.max(0, progress), 100))
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const batch = Array.from(pending.entries())
        pending.clear()
        batch.forEach(([pendingFile, pendingProgress]) => {
          storeRef.current.dispatch({
            type: 'SET_PROGRESS',
            file: pendingFile,
            progress: pendingProgress,
            late: true,
          })
        })
      })
    }
  }).current

  React.useEffect(() => {
    if (isControlled) {
      store.dispatch({ type: 'SET_FILES', files: value })
    } else if (
      defaultValue &&
      defaultValue.length > 0 &&
      !store.getState().files.size
    ) {
      store.dispatch({ type: 'SET_FILES', files: defaultValue })
    }
  }, [value, defaultValue, isControlled, store])

  React.useEffect(() => {
    return (): void => {
      for (const file of files.keys()) {
        const cachedUrl = urlCache.get(file)
        if (cachedUrl) {
          URL.revokeObjectURL(cachedUrl)
        }
      }
    }
  }, [files, urlCache])

  const onFilesUpload = React.useCallback(
    async (uploadFiles: Array<File>) => {
      try {
        for (const file of uploadFiles) {
          store.dispatch({ type: 'SET_PROGRESS', file, progress: 0 })
        }

        if (onUpload) {
          await onUpload(uploadFiles, {
            onProgress,
            onSuccess: (file) => {
              store.dispatch({ type: 'SET_SUCCESS', file })
            },
            onError: (file, error) => {
              store.dispatch({
                type: 'SET_ERROR',
                file,
                error: error.message ?? m.kit_file_upload_send_failed(),
              })
            },
          })
        } else {
          for (const file of uploadFiles) {
            store.dispatch({ type: 'SET_SUCCESS', file })
          }
        }
      } catch (error) {
        const errorMessage = caughtMessage(
          error,
          m.kit_file_upload_send_failed(),
        )
        for (const file of uploadFiles) {
          store.dispatch({
            type: 'SET_ERROR',
            file,
            error: errorMessage,
          })
        }
      }
    },
    [store, onUpload, onProgress],
  )

  const onFilesChange = React.useCallback(
    (originalFiles: Array<File>) => {
      if (disabled) return

      let filesToProcess = [...originalFiles]
      let hasRejection = false

      if (maxFiles) {
        const currentCount = store.getState().files.size
        const remainingSlotCount = Math.max(0, maxFiles - currentCount)

        if (remainingSlotCount < filesToProcess.length) {
          const rejectedFiles = filesToProcess.slice(remainingSlotCount)
          hasRejection = true

          filesToProcess = filesToProcess.slice(0, remainingSlotCount)

          for (const file of rejectedFiles) {
            let rejectionMessage: string = m.kit_file_upload_max_files({
              max: maxFiles,
            })

            if (onFileValidate) {
              const validationMessage = onFileValidate(file)
              if (validationMessage) {
                rejectionMessage = validationMessage
              }
            }

            onFileReject?.(file, rejectionMessage)
          }
        }
      }

      const acceptedFiles: Array<File> = []

      for (const file of filesToProcess) {
        let rejected = false
        let rejectionMessage = ''

        if (onFileValidate) {
          const validationMessage = onFileValidate(file)
          if (validationMessage) {
            rejectionMessage = validationMessage
            onFileReject?.(file, rejectionMessage)
            rejected = true
            hasRejection = true
            continue
          }
        }

        if (acceptTypes) {
          if (!matchesAccept(file, acceptTypes)) {
            rejectionMessage = m.kit_file_upload_type_not_accepted()
            onFileReject?.(file, rejectionMessage)
            rejected = true
            hasRejection = true
          }
        }

        if (maxSize && file.size > maxSize) {
          rejectionMessage = m.kit_file_upload_too_large()
          onFileReject?.(file, rejectionMessage)
          rejected = true
          hasRejection = true
        }

        if (!rejected) acceptedFiles.push(file)
      }

      if (hasRejection) {
        store.dispatch({ type: 'SET_INVALID', invalid: hasRejection })
        setTimeout(() => {
          store.dispatch({ type: 'SET_INVALID', invalid: false })
        }, 2000)
      }

      if (acceptedFiles.length > 0) {
        // The store's `ADD_FILES` already calls `onValueChange` with the new list;
        // calling it again here fired the callback twice per selection (and the
        // field upload, twice).
        store.dispatch({ type: 'ADD_FILES', files: acceptedFiles })

        if (onAccept) {
          onAccept(acceptedFiles)
        }

        for (const file of acceptedFiles) {
          onFileAccept?.(file)
        }

        if (onUpload) {
          // `setTimeout`, not `requestAnimationFrame` (#58c): with the tab in the
          // background rAF does not fire and the files stayed at "Pronto para
          // enviar". It only needs to leave the dispatch cycle above.
          setTimeout(() => {
            void onFilesUpload(acceptedFiles)
          }, 0)
        }
      }
    },
    [
      store,
      onAccept,
      onFileAccept,
      onUpload,
      onFilesUpload,
      maxFiles,
      onFileValidate,
      onFileReject,
      acceptTypes,
      maxSize,
      disabled,
    ],
  )

  const onInputChange = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const chosen = Array.from(event.target.files ?? [])
      onFilesChange(chosen)
      event.target.value = ''
    },
    [onFilesChange],
  )

  const contextValue = React.useMemo<FileUploadContextValue>(
    () => ({
      dropzoneId,
      inputId,
      listId,
      labelId,
      dir,
      disabled,
      inputRef,
      urlCache,
    }),
    [dropzoneId, inputId, listId, labelId, dir, disabled, urlCache],
  )

  const RootPrimitive: React.ElementType = 'div'

  let dataDisabled: '' | undefined
  if (disabled) {
    dataDisabled = ''
  }

  return (
    <StoreContext.Provider value={store}>
      <FileUploadContext.Provider value={contextValue}>
        <RootPrimitive
          data-disabled={dataDisabled}
          data-slot="file-upload"
          data-testid="file-upload"
          dir={dir}
          {...rootProps}
          className={cn('relative flex flex-col gap-2', className)}
        >
          {children}
          <input
            data-testid="file-upload-input"
            type="file"
            id={inputId}
            aria-labelledby={labelId}
            aria-describedby={dropzoneId}
            ref={inputRef}
            tabIndex={-1}
            accept={accept}
            name={name}
            className="sr-only"
            disabled={disabled}
            multiple={multiple}
            required={required}
            onChange={onInputChange}
          />
          <span
            id={labelId}
            className="sr-only"
          >
            {label ?? m.kit_file_upload_upload_file()}
          </span>
        </RootPrimitive>
      </FileUploadContext.Provider>
    </StoreContext.Provider>
  )
}

/**
 * Hands dropped or pasted files to the `<input type="file">`, through the same
 * `change` as the manual pick: validation and upload stay on a single path.
 */
function feedInput(input: HTMLInputElement | null, files: Array<File>): void {
  if (!input) return
  const dataTransfer = new DataTransfer()
  for (const file of files) dataTransfer.items.add(file)
  input.files = dataTransfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

type FileUploadDropzoneProps = React.ComponentProps<'div'>

function FileUploadDropzone(props: FileUploadDropzoneProps): React.JSX.Element {
  const {
    className,
    onClick: onClickProp,
    onDragOver: onDragOverProp,
    onDragEnter: onDragEnterProp,
    onDragLeave: onDragLeaveProp,
    onDrop: onDropProp,
    onPaste: onPasteProp,
    onKeyDown: onKeyDownProp,
    ...dropzoneProps
  } = props

  const context = useFileUploadContext(DROPZONE_NAME)
  const store = useStoreContext(DROPZONE_NAME)
  const dragOver = useStore((state) => state.dragOver)
  const invalid = useStore((state) => state.invalid)

  const onClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    onClickProp?.(event)

    if (event.defaultPrevented) return

    const isFromTrigger = targetHTMLElement(event.target)?.closest(
      '[data-slot="file-upload-trigger"]',
    )

    if (!isFromTrigger) {
      context.inputRef.current?.click()
    }
  }

  // `dragenter` and `dragover` do the same: they mark the drag as over.
  const markDragOver =
    (handler: React.DragEventHandler<HTMLDivElement> | undefined) =>
    (event: React.DragEvent<HTMLDivElement>): void => {
      handler?.(event)

      if (event.defaultPrevented) return

      event.preventDefault()
      store.dispatch({ type: 'SET_DRAG_OVER', dragOver: true })
    }

  const onDragLeave = (event: React.DragEvent<HTMLDivElement>): void => {
    onDragLeaveProp?.(event)

    if (event.defaultPrevented) return

    const relatedTarget = targetNode(event.relatedTarget)
    if (relatedTarget && event.currentTarget.contains(relatedTarget)) return

    event.preventDefault()
    store.dispatch({ type: 'SET_DRAG_OVER', dragOver: false })
  }

  const onDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    onDropProp?.(event)

    if (event.defaultPrevented) return

    event.preventDefault()
    store.dispatch({ type: 'SET_DRAG_OVER', dragOver: false })

    feedInput(context.inputRef.current, Array.from(event.dataTransfer.files))
  }

  const onPaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    onPasteProp?.(event)

    if (event.defaultPrevented) return

    event.preventDefault()
    store.dispatch({ type: 'SET_DRAG_OVER', dragOver: false })

    const items = event.clipboardData?.items
    if (!items) return

    const files: Array<File> = []
    for (const item of items) {
      if (item?.kind === 'file') {
        const file = item.getAsFile()
        if (file) {
          files.push(file)
        }
      }
    }

    if (files.length === 0) return

    feedInput(context.inputRef.current, files)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    onKeyDownProp?.(event)

    if (
      !event.defaultPrevented &&
      (event.key === 'Enter' || event.key === ' ')
    ) {
      event.preventDefault()
      context.inputRef.current?.click()
    }
  }

  const DropzonePrimitive: React.ElementType = 'div'

  let dropzoneDataDisabled: '' | undefined
  if (context.disabled) {
    dropzoneDataDisabled = ''
  }
  let dropzoneDataDragging: '' | undefined
  if (dragOver) {
    dropzoneDataDragging = ''
  }
  let dropzoneDataInvalid: '' | undefined
  if (invalid) {
    dropzoneDataInvalid = ''
  }
  let dropzoneTabIndex: number | undefined = 0
  if (context.disabled) {
    dropzoneTabIndex = undefined
  }

  return (
    <DropzonePrimitive
      role="region"
      id={context.dropzoneId}
      aria-controls={`${context.inputId} ${context.listId}`}
      data-disabled={dropzoneDataDisabled}
      data-dragging={dropzoneDataDragging}
      data-invalid={dropzoneDataInvalid}
      data-slot="file-upload-dropzone"
      dir={context.dir}
      tabIndex={dropzoneTabIndex}
      {...dropzoneProps}
      className={cn(
        'relative flex select-none flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 outline-none transition-colors hover:bg-accent/30 focus-visible:border-ring/50 data-disabled:pointer-events-none data-dragging:border-primary/30 data-invalid:border-destructive data-dragging:bg-accent/30 data-invalid:ring-destructive/20',
        className,
      )}
      onClick={onClick}
      onDragEnter={markDragOver(onDragEnterProp)}
      onDragLeave={onDragLeave}
      onDragOver={markDragOver(onDragOverProp)}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  )
}

type FileUploadTriggerProps = useRender.ComponentProps<'button'>

function FileUploadTrigger(props: FileUploadTriggerProps): React.JSX.Element {
  const { render, onClick: onClickProp, ...triggerProps } = props
  const context = useFileUploadContext(TRIGGER_NAME)

  const onClick = (event: React.MouseEvent<HTMLButtonElement>): void => {
    onClickProp?.(event)

    if (event.defaultPrevented) return

    context.inputRef.current?.click()
  }

  let triggerDataDisabled: '' | undefined
  if (context.disabled) {
    triggerDataDisabled = ''
  }

  return useRender({
    render,
    defaultTagName: 'button',
    props: {
      type: 'button',
      'aria-controls': context.inputId,
      'data-disabled': triggerDataDisabled,
      'data-slot': 'file-upload-trigger',
      ...triggerProps,
      disabled: context.disabled,
      onClick,
    },
  })
}

type FileUploadListProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly orientation?: 'horizontal' | 'vertical'
    readonly forceMount?: boolean
  }
>

function FileUploadList(props: FileUploadListProps): React.JSX.Element | null {
  const {
    className,
    orientation = 'vertical',
    forceMount,
    ...listProps
  } = props

  const context = useFileUploadContext(LIST_NAME)
  const fileCount = useStore((state) => state.files.size)
  const shouldRender = forceMount || fileCount > 0

  if (!shouldRender) return null

  const ListPrimitive: React.ElementType = 'div'

  let listDataState: 'active' | 'inactive' = 'inactive'
  if (shouldRender) {
    listDataState = 'active'
  }

  return (
    <ListPrimitive
      role="list"
      id={context.listId}
      data-orientation={orientation}
      data-slot="file-upload-list"
      data-state={listDataState}
      dir={context.dir}
      {...listProps}
      className={cn(
        'data-[state=inactive]:fade-out-0 data-[state=active]:fade-in-0 data-[state=inactive]:slide-out-to-top-2 data-[state=active]:slide-in-from-top-2 flex flex-col gap-2 data-[state=active]:animate-in data-[state=inactive]:animate-out',
        'data-[orientation=horizontal]:flex-row data-[orientation=horizontal]:overflow-x-auto data-[orientation=horizontal]:p-1.5',
        className,
      )}
    />
  )
}

type FileUploadClearProps = Merge<
  React.ComponentProps<'button'>,
  {
    readonly forceMount?: boolean
  }
>

function FileUploadClear(
  props: FileUploadClearProps,
): React.JSX.Element | null {
  const { forceMount, disabled, onClick: onClickProp, ...clearProps } = props

  const context = useFileUploadContext(CLEAR_NAME)
  const store = useStoreContext(CLEAR_NAME)
  const fileCount = useStore((state) => state.files.size)

  const isDisabled = disabled || context.disabled

  const onClick = (event: React.MouseEvent<HTMLButtonElement>): void => {
    onClickProp?.(event)

    if (event.defaultPrevented) return

    store.dispatch({ type: 'CLEAR' })
  }

  const shouldRender = forceMount || fileCount > 0

  if (!shouldRender) return null

  const ClearPrimitive: React.ElementType = 'button'

  let clearDataDisabled: '' | undefined
  if (isDisabled) {
    clearDataDisabled = ''
  }

  return (
    <ClearPrimitive
      type="button"
      aria-controls={context.listId}
      data-slot="file-upload-clear"
      data-disabled={clearDataDisabled}
      {...clearProps}
      disabled={isDisabled}
      onClick={onClick}
    />
  )
}

export {
  FileUploadClear as Clear,
  FileUploadDropzone as Dropzone,
  FileUploadRoot as FileUpload,
  FileUploadClear,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadItemProgress,
  FileUploadList,
  FileUploadTrigger,
  FileUploadItem as Item,
  FileUploadItemDelete as ItemDelete,
  FileUploadItemMetadata as ItemMetadata,
  FileUploadItemPreview as ItemPreview,
  FileUploadItemProgress as ItemProgress,
  FileUploadList as List,
  FileUploadRoot as Root,
  FileUploadTrigger as Trigger,
  useStore as useFileUpload,
  type FileUploadRootProps as FileUploadProps,
}
