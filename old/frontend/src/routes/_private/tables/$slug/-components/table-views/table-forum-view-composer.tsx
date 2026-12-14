import React from 'react'

import { settle } from '#/lib/detached'

import {
  ForumComposer,
  ForumComposerActions,
  ForumComposerAttachments,
  ForumComposerCancelEdit,
  ForumComposerEditor,
  ForumComposerMentions,
  ForumComposerReply,
  ForumComposerSend,
  ForumComposerUpload,
} from '../forum'
import type { ForumComposerState } from './use-forum-composer-state'
import type { ForumComposerLayout, ForumMessage } from '../forum/forum-types'

type TableForumViewComposerProps = {
  readonly composer: ForumComposerState
  readonly layout: ForumComposerLayout
  readonly replyMessage: ForumMessage | null
  readonly onSend: () => Promise<void>
}

export function TableForumViewComposer({
  composer,
  layout,
  replyMessage,
  onSend,
}: TableForumViewComposerProps): React.JSX.Element {
  const {
    composerForm,
    composerText,
    composerMentions,
    composerFiles,
    setComposerStorages,
    setReplyToId,
    editingIndex,
    focusTick,
    resetComposer,
    handleEditorReady,
  } = composer

  return (
    <ForumComposer layout={layout}>
      {replyMessage && (
        <ForumComposerReply
          author={replyMessage.author}
          onCancel={() => setReplyToId(null)}
        />
      )}
      <ForumComposerEditor
        value={composerText}
        onChange={(value) => composerForm.setValue('text', value)}
        focusKey={focusTick}
        onEditorReady={handleEditorReady}
      />
      <ForumComposerAttachments
        storages={composer.composerStorages}
        onRemove={(storageId) =>
          setComposerStorages((prev) =>
            prev.filter((item) => item._id !== storageId),
          )
        }
      />
      <ForumComposerActions>
        <ForumComposerMentions
          value={composerMentions}
          onChange={(value) => composerForm.setValue('mentions', value)}
        />
        <ForumComposerUpload
          files={composerFiles}
          onFilesChange={(value) => composerForm.setValue('files', value)}
          onStoragesChange={(storages) =>
            setComposerStorages((prev) => {
              const map = new Map(prev.map((item) => [item._id, item]))
              storages.forEach((item) => map.set(item._id, item))
              return Array.from(map.values())
            })
          }
        />
        <ForumComposerSend
          onSend={(...args) => settle(onSend(...args))}
          isEditing={editingIndex !== null}
        />
        {editingIndex !== null && (
          <ForumComposerCancelEdit onClick={resetComposer} />
        )}
      </ForumComposerActions>
    </ForumComposer>
  )
}
