import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { shapeGuard } from '#/lib/payload-guard'
import type { WorkspaceAiAccessShowResponse } from '@lowcodejs/shared'

import { apiPath, requestChecked } from '../http'
import type { ReadOptions } from './_shared'

/**
 * The agent credentials that **the signed-in user** generated for this board.
 *
 * The secret is not here, and there is no way to ask for it again: it existed once,
 * in the creation response. This list serves to recognize (`tokenPrefix`),
 * track (`lastUsedAt`, `usageCount`) and revoke.
 */
const isAiAccessList = shapeGuard<{
  data: Array<WorkspaceAiAccessShowResponse>
}>({
  data: 'array',
})

export const aiAccessesQueryOptions = (
  slug: string,
): ReadOptions<
  { data: Array<WorkspaceAiAccessShowResponse> },
  ReturnType<typeof queryKeys.tables.aiAccess>
> =>
  queryOptions({
    queryKey: queryKeys.tables.aiAccess(slug),
    queryFn: async ({ signal }) => {
      return requestChecked(
        apiPath`/tables/${slug}/ai-access`,
        isAiAccessList,
        { signal },
      )
    },
    enabled: Boolean(slug),
  })
