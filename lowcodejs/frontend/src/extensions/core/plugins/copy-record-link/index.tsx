import { LinkIcon } from '@phosphor-icons/react'
import React from 'react'

import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { copyText, rowShareUrl } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

type Props = {
  /** Table in focus. Received via the `<ExtensionSlot id="table.row.actions">` context. */
  table?: WorkspaceTableShowResponse
  /** Record of the row where the dropdown was opened. */
  row: WorkspaceRowShowResponse
  /** Slug of the current table. */
  slug: string
}

export default function CopyRecordLinkPlugin({
  row,
  slug,
}: Props): React.JSX.Element {
  async function handleCopy(): Promise<void> {
    // With a friendly slug (a field configured on the table), the link uses the clean URL
    // /tables/<slug>/<sharedRowSlug>; the frontend route resolves it through the backend and
    // redirects to /row/<_id>. Without a slug, it falls back directly to the _id.
    // `shareUrl` puts `/w/<workspace>` in front: without it, whoever opens it with another
    // active workspace lands on the wrong plane and does not find the record.
    await copyText(rowShareUrl(slug, row), {
      title: m.kit_attachment_link_copied(),
      description: m.rows_copy_link_description(),
      kind: 'success',
    })
  }

  return (
    <DropdownMenuItem
      className="w-full cursor-pointer"
      closeOnClick={false}
      onClick={() => void handleCopy()}
      data-testid="plugin-copy-record-link"
    >
      <LinkIcon data-icon="inline-start" />
      <span>{m.common_copy_link()}</span>
    </DropdownMenuItem>
  )
}
