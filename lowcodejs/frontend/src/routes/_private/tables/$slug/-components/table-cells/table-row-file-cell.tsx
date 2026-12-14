import { DownloadIcon, FileIcon } from '@phosphor-icons/react'

import { AttachmentContextMenu } from '#/components/common/multi-file-upload'
import { Picture } from '#/components/common/picture'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { FIELD_TYPE } from '#/lib/entity'
import { readField } from '#/lib/row-read'
import { downloadStorage } from '#/lib/storage-url'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

const GALLERY_LINK_CLASS =
  'flex flex-col items-center gap-1 text-center underline underline-offset-2'

type OpenFileLinkProps = {
  readonly storage: WorkspaceFileShowResponse
  readonly className: string
  readonly title?: string
  readonly children: React.ReactNode
}

/** Link that opens the attachment in a new tab, with the attachment context menu. */
function OpenFileLink({
  storage,
  className,
  title = m.kit_table_row_file_cell_open_new_tab({
    originalName: storage.originalName,
  }),
  children,
}: OpenFileLinkProps): React.JSX.Element {
  // The `url` comes from the server (`APP_SERVER_URL` + filename), but an object
  // saved on the row without going through the populate would arrive here with an arbitrary
  // scheme; React 19 only neutralizes `javascript:`, and `data:` opened HTML
  // in the new tab. The same filter as `downloadStorage` (F9-02).
  let href: string | undefined
  if (isSafeHref(storage.url)) href = storage.url

  return (
    <AttachmentContextMenu storage={storage}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={(e) => e.stopPropagation()}
        title={title}
      >
        {children}
      </a>
    </AttachmentContextMenu>
  )
}

type TableRowFileCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly isGallery?: boolean
  readonly isCardOrMosaic?: boolean
}

export function TableRowFileCell({
  field,
  row,
  isGallery = false,
  isCardOrMosaic = false,
}: TableRowFileCellProps): React.JSX.Element {
  const values = readField(row, { ...field, type: FIELD_TYPE.FILE })

  if (values.length === 0) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  return (
    <ul
      data-slot="table-row-file-cell"
      data-testid="file-cell"
      className={cn(
        'flex flex-col gap-1',
        isGallery && 'grid grid-cols-4',
        // Cover: the list and the item take the cover box, otherwise the image
        // `object-cover` has no height to cover and an empty strip is left.
        isCardOrMosaic && 'h-full',
      )}
    >
      {values.map((value) => {
        const isImage = value.mimetype.includes('image')

        if ((isGallery || isCardOrMosaic) && isImage) {
          return (
            <li
              key={value._id}
              className={cn(isCardOrMosaic && 'h-full')}
            >
              <OpenFileLink
                storage={value}
                className={cn(
                  GALLERY_LINK_CLASS,
                  isCardOrMosaic &&
                    'h-full w-full overflow-hidden no-underline justify-center',
                )}
              >
                <Picture
                  src={value.url}
                  alt={value.originalName}
                  width={64}
                  height={64}
                  position="fold"
                  className={cn(
                    'object-cover',
                    isCardOrMosaic && 'size-full h-full block',
                    !isCardOrMosaic && 'size-16',
                  )}
                />
                {!isCardOrMosaic && (
                  <span className="text-xs text-center">
                    {value.originalName}
                  </span>
                )}
              </OpenFileLink>
            </li>
          )
        }

        if ((isGallery || isCardOrMosaic) && !isImage) {
          return (
            <li key={value._id}>
              <OpenFileLink
                storage={value}
                className={GALLERY_LINK_CLASS}
              >
                <FileIcon
                  className="size-16 text-muted-foreground"
                  strokeWidth={1}
                />
                <span className="text-xs text-center">
                  {value.originalName}
                </span>
              </OpenFileLink>
            </li>
          )
        }

        return (
          <li
            key={value._id}
            className="flex items-center gap-2"
          >
            <OpenFileLink
              storage={value}
              className="text-sm text-primary underline underline-offset-2"
              title={m.tables_table_row_file_cell_open_new_tab_right_click({
                originalName: value.originalName,
              })}
            >
              {value.originalName}
            </OpenFileLink>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={m.tables_table_row_file_cell_download({
                originalName: value.originalName,
              })}
              title={m.common_download()}
              // 16px icon: `after` extends the touch area to 24px
              // (WCAG 2.5.8) without changing the row design.
              className="relative size-auto text-muted-foreground hover:bg-transparent hover:text-primary after:absolute after:-inset-1"
              onClick={(e) => {
                e.stopPropagation()
                void downloadStorage(value)
              }}
            >
              <DownloadIcon />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
