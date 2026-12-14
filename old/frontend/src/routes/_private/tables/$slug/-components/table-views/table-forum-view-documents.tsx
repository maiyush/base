import React from 'react'

import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { ScrollArea } from '#/components/ui/scroll-area'
import { m } from '#/paraglide/messages.js'

import { ForumDocuments } from '../forum'
import type { ForumDocument } from '../forum/forum-types'

type TableForumViewDocumentsProps = {
  readonly hasActiveChannel: boolean
  readonly documents: Array<ForumDocument>
}

export function TableForumViewDocuments({
  hasActiveChannel,
  documents,
}: TableForumViewDocumentsProps): React.JSX.Element {
  return (
    <ScrollArea className="h-full">
      <div className="h-full p-4">
        {hasActiveChannel && (
          <>
            <ForumDocuments documents={documents} />
            {documents.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyDescription>
                    {m.views_table_forum_view_no_document_attached_attachments_channel()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </>
        )}
        {!hasActiveChannel && (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyDescription>
                {m.views_table_forum_view_select_channel_see_documents()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </ScrollArea>
  )
}
