import React from 'react'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { m } from '#/paraglide/messages.js'

type RequestedDelete<T> = {
  readonly handle: ConfirmHandle
  readonly target: { readonly item: T; readonly nonce: number } | null
}

type TableForumViewDeleteDialogsProps = {
  readonly deleteChannel: RequestedDelete<string>
  /** The alert title names the channel: the confirmation must say what will vanish. */
  readonly deleteChannelTitle: string
  readonly onDeleteChannel: (id: string, close: () => void) => void
  readonly deleteMessageRequest: RequestedDelete<number>
  readonly onDeleteMessage: (index: number, close: () => void) => void
}

export function TableForumViewDeleteDialogs({
  deleteChannel,
  deleteChannelTitle,
  onDeleteChannel,
  deleteMessageRequest,
  onDeleteMessage,
}: TableForumViewDeleteDialogsProps): React.JSX.Element {
  return (
    <React.Fragment>
      <ConfirmDialog
        key={deleteChannel.target?.nonce ?? 'delete-channel'}
        handle={deleteChannel.handle}
        isPending={false}
        testId="forum-delete-channel-dialog"
        onConfirm={(close) => {
          const id = deleteChannel.target?.item
          if (!id) return
          onDeleteChannel(id, close)
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.views_table_forum_view_delete({ deleteChannelTitle })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.views_table_forum_view_channel_messages_removed_too_action()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>
            {m.views_table_forum_view_delete_channel()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <ConfirmDialog
        key={deleteMessageRequest.target?.nonce ?? 'delete-message'}
        handle={deleteMessageRequest.handle}
        isPending={false}
        testId="forum-delete-message-dialog"
        onConfirm={(close) => {
          const index = deleteMessageRequest.target?.item
          if (index === undefined) return
          onDeleteMessage(index, close)
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.views_table_forum_view_delete_message_2()}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.views_table_forum_view_message_leaves_channel_everyone_action()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>
            {m.views_table_forum_view_delete_message()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </React.Fragment>
  )
}
