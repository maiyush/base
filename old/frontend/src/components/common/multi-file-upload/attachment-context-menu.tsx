import {
  ArrowSquareOutIcon,
  DownloadIcon,
  LinkIcon,
} from '@phosphor-icons/react'
import React from 'react'

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuTrigger,
} from '#/components/ui/context-menu'
import { copyText } from '#/lib/share'
import { downloadStorage, getStorageInlineUrl } from '#/lib/storage-url'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

type AttachmentContextMenuProps = {
  readonly storage: Pick<
    WorkspaceFileShowResponse,
    '_id' | 'url' | 'originalName'
  >
  readonly children: React.ReactElement
}

export function AttachmentContextMenu({
  storage,
  children,
}: AttachmentContextMenuProps): React.JSX.Element {
  const inlineUrl = getStorageInlineUrl(storage)

  // Through `copyText`: `writeText` rejects without permission, on plain http or
  // with the tab unfocused, and here the rejection bubbled up with no notice.
  const handleCopyLink = async (): Promise<void> => {
    await copyText(inlineUrl, { title: m.kit_attachment_link_copied() })
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger render={children} />
      {/* The React event crosses the portal: without `stopPropagation`, the
          click on the item bubbled up to the list `<tr onClick>` and opened the
          record instead of copying or downloading. */}
      <ContextMenuContent
        className="w-52"
        onClick={(event) => event.stopPropagation()}
      >
        <ContextMenuGroup>
          <ContextMenuItem
            render={(props) => (
              // The link text is the item's `children`, which Base UI hands over
              // in the `render` props.
              <a
                {...props}
                href={inlineUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {props.children}
              </a>
            )}
          >
            <ArrowSquareOutIcon />
            {m.kit_attachment_context_menu_open_new_tab()}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => void downloadStorage(storage)}>
            <DownloadIcon />
            {m.kit_attachment_context_menu_save_file()}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => void handleCopyLink()}>
            <LinkIcon />
            {m.common_copy_link()}
          </ContextMenuItem>
        </ContextMenuGroup>
      </ContextMenuContent>
    </ContextMenu>
  )
}
