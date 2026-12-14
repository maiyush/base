import { toast } from 'sonner'

import { workspaceHref } from '#/lib/menu/menu-access-permissions'
import { readWorkspaceCookie } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'

/**
 * Shareable address of an app route, with the workspace prefix.
 *
 * Without `/w/<workspace>`, whoever opens the link outside the active workspace lands on the
 * installation plane and the API responds `TABLE_NOT_FOUND`. The record share
 * already built it this way; the table one and the embed did not.
 */
export function shareUrl(path: string): string {
  const workspace = readWorkspaceCookie() ?? ''
  return `${window.location.origin}${workspaceHref(workspace, path)}`
}

/**
 * Copies and only then notifies. `writeText` without `await` confirmed "copied"
 * even when the browser refused (no permission, plain http, unfocused tab).
 *
 * When refused, the toast offers the text in a `prompt`, which already opens with it
 * selected: without that the person had no way at all to take the link.
 */
export async function copyText(
  text: string,
  success: {
    title: string
    description?: string
    /**
     * The success toast type. `info` is the one for the table link and code
     * copies; `success` is the plugins' one (copy record link, password), which
     * always notified this way and whose e2e checks the type.
     */
    kind?: 'info' | 'success'
  },
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    if (success.kind === 'success') {
      toast.success(success.title, { description: success.description })
      return
    }
    toast.info(success.title, { description: success.description })
  } catch {
    toast.error(m.kit_share_could_not_copy(), {
      description: m.kit_share_browser_denied_access_clipboard(),
      action: {
        label: m.kit_share_show_copy(),
        onClick: () => {
          window.prompt(m.kit_share_copy_text_below_ctrl_c(), text)
        },
      },
    })
  }
}

/** The table link on the clipboard (list, row menu and the table screen). */
export function copyTableLink(
  slug: string,
  description?: string,
): Promise<void> {
  return copyText(shareUrl(`/tables/${slug}`), {
    title: m.tables_share_link_copied(),
    description,
  })
}

/**
 * The shareable link of a record: the clean URL `/tables/<slug>/<sharedRowSlug>`
 * when the table has a friendly slug, otherwise the `_id` fallback.
 */
export function rowShareUrl(
  slug: string,
  row: { _id: string; sharedRowSlug?: string | null },
): string {
  if (row.sharedRowSlug) {
    return shareUrl(`/tables/${slug}/${row.sharedRowSlug}`)
  }
  return shareUrl(`/tables/${slug}/row/${row._id}`)
}
