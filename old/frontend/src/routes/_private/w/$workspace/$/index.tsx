import { createFileRoute } from '@tanstack/react-router'

import { fetchRowPreview, rowPreviewHead } from '#/lib/row-preview'

import { validateWorkspaceEntrySearch } from './-search'
import {
  normalizeSplatPath,
  parseSharedRowPath,
} from '../../-components/shared-link-path'

/**
 * Entry through a link into a workspace: `/w/<slug>/<rest>` pins the workspace and
 * redirects to the real route, without the prefix.
 *
 * The prefix exists **only** for this: the screens live at the root, and the workspace is the
 * data scope, not a path segment. Putting it in every URL would require
 * rewriting the ~130 routes and still would only repeat what the
 * `X-Workspace` header already says — and simple-hub is explicit that the URL authorizes
 * nothing, what decides the scope is what travels with the request.
 *
 * It is the link the record Share button copies: without the prefix, whoever
 * opens the link outside that workspace (another member, anonymous, crawler) lands on the
 * installation plan and the API answers `TABLE_NOT_FOUND`.
 *
 * **No `ssr: false`.** `_private` is `data-only`, and this child inherits it: the
 * `loader` runs on the server and gives the `<title>`/`og:title` to the crawler of the shared
 * link; the component, which writes `document.cookie` and reloads, only
 * runs in the browser. The previous `beforeLoad` wrote the cookie, and that is why it
 * needed `ssr: false` — which left the crawler without any `head`.
 */
export const Route = createFileRoute('/_private/w/$workspace/$/')({
  validateSearch: validateWorkspaceEntrySearch,
  loaderDeps: ({ search }) => ({ _id: search._id }),

  /**
   * The preview of the pointed record, read **in the link workspace** — the explicit
   * header replaces the cookie the crawler does not have. A path that is not a
   * record has no preview, and the root `head` applies.
   */
  loader: async ({ params, deps }) => {
    const target = parseSharedRowPath(
      normalizeSplatPath(params._splat),
      deps._id,
    )
    if (!target) return { preview: null }

    return {
      preview: await fetchRowPreview({
        ...target,
        workspace: params.workspace,
      }),
    }
  },

  head: ({ loaderData, matches }) => {
    if (!loaderData?.preview) return { meta: [] }
    return rowPreviewHead({ matches }, loaderData.preview)
  },
})
