import { useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import type {
  MentionItem,
  MentionPage,
  ResolveMentionPage,
} from '#/components/common/rich-editor'
import { usersLookupQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserLookupResponse,
  Paginated,
} from '@lowcodejs/shared'

export type UseUserMentionSearch = {
  resolvePage: ResolveMentionPage
}

/**
 * A page of mention candidates. Reads `/users/lookup` and not
 * `/users/paginated`: mentioning someone does not require MANAGE_USERS, and a regular
 * user got 403 when typing @ in the forum (VIEW-FORUM-01a). The route already only returns
 * active workspace members, so there is no `status` here, and no `email` either, which
 * the list item treats as optional.
 */
export async function resolveUserMentionPage(
  queryClient: QueryClient,
  query: string,
  page: number,
): Promise<MentionPage> {
  return resolveMentionPageFrom(query, page, (params) =>
    queryClient.query(usersLookupQueryOptions(params)),
  )
}

/** Reads one lookup-shaped page (`_id` and `name`) for the given search. */
export type MentionSource = (params: {
  page: number
  perPage: number
  search?: string
}) => Promise<Paginated<AdministratorUserLookupResponse>>

/** A mention page read from any lookup-shaped route (`users/lookup`, `mention-candidates`). */
export async function resolveMentionPageFrom(
  query: string,
  page: number,
  source: MentionSource,
): Promise<MentionPage> {
  const trimmed = query.trim()
  let search: string | undefined
  if (trimmed.length > 0) search = trimmed
  const response = await source({ page, perPage: 10, search })
  const items = response.data.map((user): MentionItem => ({
    id: user._id,
    label: user.name || m.common_user(),
  }))
  const hasMore = page < response.meta.lastPage
  return { items, hasMore }
}

export function useUserMentionSearch(): UseUserMentionSearch {
  // Imperative read: what triggers it is typing @, and the target is the editor
  // list, not a render. The cache still applies: the same term typed
  // twice does not go to the network twice.
  const queryClient = useQueryClient()

  const resolvePage = (query: string, page: number): Promise<MentionPage> =>
    resolveUserMentionPage(queryClient, query, page)

  return { resolvePage }
}
