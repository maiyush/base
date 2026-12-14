import { useRender } from '@base-ui/react/use-render'
import {
  FileAudioIcon,
  FileCodeIcon,
  FileIcon,
  FileTextIcon,
  FileVideoIcon,
  FileZipIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import * as React from 'react'

import { Picture } from '#/components/common/picture'
import { useRequiredContext } from '#/hooks/use-required-context'
import { formatFileSize } from '#/lib/br-number'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import {
  useFileUploadContext,
  useStore,
  useStoreContext,
} from './file-upload-store'
import type { FileState } from './file-upload-store'

const ITEM_NAME = 'FileUploadItem'
const ITEM_PREVIEW_NAME = 'FileUploadItemPreview'
const ITEM_METADATA_NAME = 'FileUploadItemMetadata'
const ITEM_PROGRESS_NAME = 'FileUploadItemProgress'
const ITEM_DELETE_NAME = 'FileUploadItemDelete'

type FileUploadItemContextValue = {
  readonly id: string
  readonly fileState: FileState | undefined
  readonly nameId: string
  readonly sizeId: string
  readonly statusId: string
  readonly messageId: string
}

const FileUploadItemContext =
  React.createContext<FileUploadItemContextValue | null>(null)

function useFileUploadItemContext(
  consumerName: string,
): FileUploadItemContextValue {
  return useRequiredContext(FileUploadItemContext, consumerName, ITEM_NAME)
}

type FileUploadItemProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly value: File
  }
>

function FileUploadItem(props: FileUploadItemProps): React.JSX.Element | null {
  const { value, className, ...itemProps } = props

  const id = React.useId()
  const statusId = `${id}-status`
  const nameId = `${id}-name`
  const sizeId = `${id}-size`
  const messageId = `${id}-message`

  const context = useFileUploadContext(ITEM_NAME)
  const fileState = useStore((state) => state.files.get(value))
  const fileCount = useStore((state) => state.files.size)
  const fileIndex = useStore((state) => {
    const files = Array.from(state.files.keys())
    return files.indexOf(value) + 1
  })

  const itemContext = {
    id,
    fileState,
    nameId,
    sizeId,
    statusId,
    messageId,
  }

  if (!fileState) return null

  // Screen reader text: in pt-BR, like the rest of the interface.
  let statusText = m.kit_file_upload_status_ready()
  if (fileState.error) {
    statusText = m.kit_file_upload_status_error({ error: fileState.error })
  } else if (fileState.status === 'success' || fileState.progress >= 100) {
    // 100% arrives before `SET_SUCCESS` (the file registration still runs
    // between the two): "Enviando: 100%" stayed announced with the upload done.
    statusText = m.kit_file_upload_status_done()
  } else if (fileState.status === 'uploading') {
    statusText = m.kit_file_upload_status_uploading({
      progress: fileState.progress,
    })
  }

  const ItemPrimitive: React.ElementType = 'div'

  let errorMessageId = ''
  if (fileState.error) {
    errorMessageId = messageId
  }

  return (
    <FileUploadItemContext.Provider value={itemContext}>
      <ItemPrimitive
        role="listitem"
        id={id}
        aria-setsize={fileCount}
        aria-posinset={fileIndex}
        aria-describedby={`${nameId} ${sizeId} ${statusId} ${errorMessageId}`}
        aria-labelledby={nameId}
        data-slot="file-upload-item"
        dir={context.dir}
        {...itemProps}
        className={cn(
          'relative flex items-center gap-2.5 rounded-md border p-3',
          className,
        )}
      >
        {props.children}
        <span
          id={statusId}
          className="sr-only"
        >
          {statusText}
        </span>
      </ItemPrimitive>
    </FileUploadItemContext.Provider>
  )
}

/** The icon by extension, when the mimetype did not decide first. */
const ICON_BY_EXTENSION: Record<string, Icon | undefined> = {
  ...Object.fromEntries(
    ['txt', 'md', 'rtf', 'pdf'].map((ext) => [ext, FileTextIcon]),
  ),
  ...Object.fromEntries(
    [
      'html',
      'css',
      'js',
      'jsx',
      'ts',
      'tsx',
      'json',
      'xml',
      'php',
      'py',
      'rb',
      'java',
      'c',
      'cpp',
      'cs',
      'exe',
      'msi',
      'app',
      'apk',
      'deb',
      'rpm',
    ].map((ext) => [ext, FileCodeIcon]),
  ),
  ...Object.fromEntries(
    ['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].map((ext) => [ext, FileZipIcon]),
  ),
}

function getFileIcon(file: File): React.JSX.Element {
  const type = file.type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''

  if (type.startsWith('video/')) return <FileVideoIcon />
  if (type.startsWith('audio/')) return <FileAudioIcon />
  if (type.startsWith('text/')) return <FileTextIcon />

  const ExtensionIcon = ICON_BY_EXTENSION[extension]
  if (ExtensionIcon) return <ExtensionIcon />
  if (type.startsWith('application/')) return <FileCodeIcon />
  return <FileIcon />
}

type FileUploadItemPreviewProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly render?: (
      file: File,
      fallback: () => React.ReactNode,
    ) => React.ReactNode
  }
>

function FileUploadItemPreview(
  props: FileUploadItemPreviewProps,
): React.JSX.Element | null {
  const { render, children, className, ...previewProps } = props

  const itemContext = useFileUploadItemContext(ITEM_PREVIEW_NAME)
  const context = useFileUploadContext(ITEM_PREVIEW_NAME)

  const getDefaultRender = (file: File): React.JSX.Element => {
    if (itemContext.fileState?.file.type.startsWith('image/')) {
      let url = context.urlCache.get(file)
      if (!url) {
        url = URL.createObjectURL(file)
        context.urlCache.set(file, url)
      }

      return (
        <Picture
          src={url}
          alt={file.name}
          width={64}
          height={64}
          position="fold"
          className="size-full object-cover"
        />
      )
    }

    return getFileIcon(file)
  }

  const onPreviewRender = (file: File): React.ReactNode => {
    if (render) {
      return render(file, () => getDefaultRender(file))
    }

    return getDefaultRender(file)
  }

  if (!itemContext.fileState) return null

  const ItemPreviewPrimitive: React.ElementType = 'div'

  return (
    <ItemPreviewPrimitive
      aria-labelledby={itemContext.nameId}
      data-slot="file-upload-preview"
      {...previewProps}
      className={cn(
        'relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border bg-accent/50 [&>svg]:size-10',
        className,
      )}
    >
      {onPreviewRender(itemContext.fileState.file)}
      {children}
    </ItemPreviewPrimitive>
  )
}

type FileUploadItemMetadataProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly size?: 'default' | 'sm'
  }
>

function FileUploadItemMetadata(
  props: FileUploadItemMetadataProps,
): React.JSX.Element | null {
  const { size = 'default', children, className, ...metadataProps } = props

  const context = useFileUploadContext(ITEM_METADATA_NAME)
  const itemContext = useFileUploadItemContext(ITEM_METADATA_NAME)

  if (!itemContext.fileState) return null

  const ItemMetadataPrimitive: React.ElementType = 'div'

  return (
    <ItemMetadataPrimitive
      data-slot="file-upload-metadata"
      dir={context.dir}
      {...metadataProps}
      className={cn('flex min-w-0 flex-1 flex-col', className)}
    >
      {children ?? (
        <>
          <span
            id={itemContext.nameId}
            className={cn(
              'truncate font-medium text-sm',
              size === 'sm' && 'font-normal text-body-sm leading-snug',
            )}
          >
            {itemContext.fileState.file.name}
          </span>
          <span
            id={itemContext.sizeId}
            className={cn(
              'truncate text-muted-foreground text-xs',
              size === 'sm' && 'text-caption leading-snug',
            )}
          >
            {formatFileSize(itemContext.fileState.file.size)}
          </span>
          {itemContext.fileState.error && (
            <span
              id={itemContext.messageId}
              className="text-destructive text-xs"
            >
              {itemContext.fileState.error}
            </span>
          )}
        </>
      )}
    </ItemMetadataPrimitive>
  )
}
type FileUploadItemProgressProps = Merge<
  React.ComponentProps<'div'>,
  {
    readonly variant?: 'linear' | 'circular' | 'fill'
    readonly size?: number
    readonly forceMount?: boolean
  }
>

function FileUploadItemProgress(
  props: FileUploadItemProgressProps,
): React.JSX.Element | null {
  const {
    variant = 'linear',
    size = 40,
    forceMount,
    className,
    ...progressProps
  } = props

  const itemContext = useFileUploadItemContext(ITEM_PROGRESS_NAME)

  if (!itemContext.fileState) return null

  const shouldRender = forceMount || itemContext.fileState.progress !== 100

  if (!shouldRender) return null

  const ItemProgressPrimitive: React.ElementType = 'div'
  const { progress } = itemContext.fileState
  const progressbarProps = {
    role: 'progressbar',
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': progress,
    'aria-valuetext': `${progress}%`,
    'aria-labelledby': itemContext.nameId,
    'data-slot': 'file-upload-progress',
  }

  switch (variant) {
    case 'circular': {
      const circumference = 2 * Math.PI * ((size - 4) / 2)
      const strokeDashoffset = circumference - (progress / 100) * circumference

      return (
        <ItemProgressPrimitive
          {...progressbarProps}
          {...progressProps}
          className={cn(
            '-translate-x-1/2 -translate-y-1/2 absolute top-1/2 left-1/2',
            className,
          )}
        >
          <svg
            className="-rotate-90 transform"
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            fill="none"
            stroke="currentColor"
          >
            <circle
              className="text-primary/20"
              strokeWidth="2"
              cx={size / 2}
              cy={size / 2}
              r={(size - 4) / 2}
            />
            <circle
              className="text-primary transition-[stroke-dashoffset] duration-300 ease-linear"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              cx={size / 2}
              cy={size / 2}
              r={(size - 4) / 2}
            />
          </svg>
        </ItemProgressPrimitive>
      )
    }

    case 'fill': {
      const topInset = 100 - progress

      return (
        <ItemProgressPrimitive
          {...progressbarProps}
          {...progressProps}
          className={cn(
            'absolute inset-0 bg-primary/50 transition-[clip-path] duration-300 ease-linear',
            className,
          )}
          style={{
            clipPath: `inset(${topInset}% 0% 0% 0%)`,
          }}
        />
      )
    }

    default:
      return (
        <ItemProgressPrimitive
          {...progressbarProps}
          {...progressProps}
          className={cn(
            'relative h-1.5 w-full overflow-hidden rounded-full bg-primary/20',
            className,
          )}
        >
          <div
            className="h-full w-full flex-1 bg-primary transition-transform motion-reduce:transition-none duration-300 ease-linear"
            style={{
              transform: `translateX(-${100 - progress}%)`,
            }}
          />
        </ItemProgressPrimitive>
      )
  }
}

type FileUploadItemDeleteProps = useRender.ComponentProps<'button'>

function FileUploadItemDelete(
  props: FileUploadItemDeleteProps,
): React.JSX.Element | null {
  const { render, onClick: onClickProp, ...deleteProps } = props

  const store = useStoreContext(ITEM_DELETE_NAME)
  const itemContext = useFileUploadItemContext(ITEM_DELETE_NAME)

  const onClick = (event: React.MouseEvent<HTMLButtonElement>): void => {
    onClickProp?.(event)

    if (!itemContext.fileState || event.defaultPrevented) return

    store.dispatch({
      type: 'REMOVE_FILE',
      file: itemContext.fileState.file,
    })
  }

  let itemAriaLabel = m.kit_file_upload_remove_file()
  if (itemContext.fileState) {
    itemAriaLabel = m.kit_file_upload_remove_named({
      name: itemContext.fileState.file.name,
    })
  }

  // `useRender` is a hook: it must run before the early return.
  const element = useRender({
    render,
    defaultTagName: 'button',
    props: {
      type: 'button',
      // An icon-only button (X) had no accessible name (#59); the caller
      // can still override it.
      'aria-label': itemAriaLabel,
      'aria-controls': itemContext.id,
      'aria-describedby': itemContext.nameId,
      'data-slot': 'file-upload-item-delete',
      ...deleteProps,
      onClick,
    },
  })

  if (!itemContext.fileState) return null

  return element
}

export {
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadItemProgress,
}
