import { apiPath, request } from '#/integrations/tanstack-query/http'
import { search } from '#/lib/list-search'
import {
  breadcrumbJsonLd,
  buildRouteHead,
  canonicalUrl,
  rootText,
} from '#/lib/page-head'
import { WORKSPACE_HEADER } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

export type RowPreview = { title: string | null; table: string }

/**
 * What the shared link `<title>`/`og:title` needs: the record title and
 * the table name, through `GET /tables/:slug/rows/preview`.
 *
 * It is that route, and not `show`, because the preview crawler is anonymous and
 * `show` refuses a table with restricted `VIEW_ROW`. The route returns only this, without
 * the visibility guard; a product decision: whoever has the link sees the title.
 *
 * `request()` directly, without QueryClient: it is a tiny GET only for the `head`,
 * and caching it by plane key would only dirty the cache the screen uses.
 */
export async function fetchRowPreview(input: {
  tableSlug: string
  rowId?: string
  rowSlug?: string
  /** The link workspace, when it comes in the URL and not in the cookie (`/w/...`). */
  workspace?: string
}): Promise<RowPreview | null> {
  const query = search({ _id: input.rowId, rowSlug: input.rowSlug })
  if (!query) return null

  let headers: Record<string, string> | undefined
  if (input.workspace) headers = { [WORKSPACE_HEADER]: input.workspace }

  try {
    return await request<RowPreview>(
      apiPath`/tables/${input.tableSlug}/rows/preview`.concat(query),
      { headers },
    )
  } catch {
    // Nonexistent workspace or record: no preview, the root head applies.
    return null
  }
}

type RowPreviewHeadContext = {
  matches: Array<{ loaderData?: unknown; pathname?: string; search?: unknown }>
}

/**
 * The `head` of a record route from the preview (or its absence). With the
 * table slug it also carries the `BreadcrumbList` (table → record) that search
 * engines show above the result.
 */
export function rowPreviewHead(
  ctx: RowPreviewHeadContext,
  preview: RowPreview | null | undefined,
  tableSlug?: string,
): Merge<
  ReturnType<typeof buildRouteHead>,
  { scripts?: Array<ReturnType<typeof breadcrumbJsonLd>> }
> {
  if (!preview) return buildRouteHead(ctx, { title: m.rows_preview_record() })
  const title = preview.title ?? preview.table
  const head = buildRouteHead(ctx, { title, subtitle: preview.table })

  const appUrl = rootText(ctx.matches[0]?.loaderData, 'appUrl') ?? ''
  const rowUrl = canonicalUrl(appUrl, ctx.matches.at(-1))
  if (!tableSlug || !rowUrl) return head

  const tableUrl = `${appUrl.replace(/\/+$/, '')}/tables/${encodeURIComponent(tableSlug)}`
  return {
    ...head,
    scripts: [
      breadcrumbJsonLd([
        { name: preview.table, url: tableUrl },
        { name: title, url: rowUrl },
      ]),
    ],
  }
}
