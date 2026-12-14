import { DownloadIcon, FileIcon } from '@phosphor-icons/react'
import React from 'react'

import { AttachmentContextMenu } from '#/components/common/multi-file-upload'
import { Picture } from '#/components/common/picture'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '#/components/ui/attachment'
import { refLabel } from '#/lib/populated-ref'
import { downloadStorage } from '#/lib/storage-url'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import type { ForumDocument } from './forum-types'

/**
 * A forum attachment: thumbnail (image) or icon, the name that opens the file
 * in a tab (with the context menu) and the download. On the documents list it carries
 * author and date (`children`); on the message, only the name.
 */
export function ForumFileAttachment({
  file,
  size,
  className,
  titleClassName,
  actionsClassName,
  iconClassName,
  children,
}: {
  readonly file: WorkspaceFileShowResponse
  readonly size?: 'sm'
  readonly className?: string
  readonly titleClassName?: string
  readonly actionsClassName?: string
  readonly iconClassName?: string
  readonly children?: React.ReactNode
}): React.JSX.Element {
  const isImage = file.mimetype.includes('image')
  let mediaVariant: 'image' | 'icon' = 'icon'
  if (isImage) mediaVariant = 'image'

  return (
    <Attachment
      size={size}
      className={className}
    >
      <AttachmentMedia variant={mediaVariant}>
        {isImage && (
          <Picture
            src={file.url}
            alt={file.originalName}
            width={40}
            height={40}
            position="fold"
          />
        )}
        {!isImage && <FileIcon className={iconClassName} />}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle className={titleClassName}>
          {file.originalName}
        </AttachmentTitle>
        {children}
      </AttachmentContent>
      <AttachmentContextMenu storage={file}>
        <AttachmentTrigger
          render={
            <a
              href={file.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={m.views_forum_documents_open({
                originalName: file.originalName,
              })}
            />
          }
        />
      </AttachmentContextMenu>
      <AttachmentActions className={actionsClassName}>
        <AttachmentAction
          aria-label={m.views_forum_documents_download({
            originalName: file.originalName,
          })}
          title={m.common_download()}
          onClick={() => void downloadStorage(file)}
        >
          <DownloadIcon />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  )
}

type ForumDocumentsProps = {
  readonly documents: ReadonlyArray<ForumDocument>
}

export function ForumDocuments({
  documents,
}: ForumDocumentsProps): React.JSX.Element {
  return (
    <div
      data-slot="forum-documents"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {documents.map((doc) => (
        <ForumFileAttachment
          key={`${doc.messageId}-${doc.file._id}`}
          file={doc.file}
          className="w-full"
          actionsClassName="self-start"
          iconClassName="text-muted-foreground"
        >
          <AttachmentDescription>
            {refLabel(doc.author, m.common_user())}
          </AttachmentDescription>
          <AttachmentDescription>{doc.dateLabel}</AttachmentDescription>
        </ForumFileAttachment>
      ))}
    </div>
  )
}
