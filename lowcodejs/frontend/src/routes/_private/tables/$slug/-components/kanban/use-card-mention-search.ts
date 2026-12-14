import { useQueryClient } from '@tanstack/react-query'

import type {
  MentionPage,
  ResolveMentionPage,
} from '#/components/common/rich-editor'
import { resolveMentionPageFrom } from '#/hooks/use-user-mention-search'
import { rowMentionCandidatesQueryOptions } from '#/integrations/tanstack-query/queries/row'

/**
 * The card comment `@` offers only who reads the table and this card, through
 * the `mention-candidates` route, not the whole workspace of `/users/lookup`:
 * whoever does not read the card would not even get the notification.
 */
export function useCardMentionSearch(
  tableSlug: string,
  rowId: string,
): { resolvePage: ResolveMentionPage } {
  const queryClient = useQueryClient()

  const resolvePage = (query: string, page: number): Promise<MentionPage> =>
    resolveMentionPageFrom(query, page, (params) =>
      queryClient.query(
        rowMentionCandidatesQueryOptions(tableSlug, rowId, params),
      ),
    )

  return { resolvePage }
}
