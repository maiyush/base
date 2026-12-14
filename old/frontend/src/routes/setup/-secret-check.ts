import type { QueryClient } from '@tanstack/react-query'

import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { setupStatusQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { clearSetupSecret, readSetupSecret } from '#/lib/setup-secret'

/**
 * Does the stored secret open the wizard? Only the server knows: with the right secret the
 * status brings the current step, with the wrong one it comes `null`. A rejected secret
 * leaves `sessionStorage`.
 *
 * Used on the gate (when typing) and on the layout (on load): before, the layout opened
 * by the mere presence of something in `sessionStorage` (F10-05). The status is
 * invalidated first because the cache may keep the response requested without the
 * secret (_doc-lib/tanstack-query.md#guides/query-invalidation).
 */
export async function confirmSetupSecret(
  queryClient: QueryClient,
): Promise<boolean> {
  if (!readSetupSecret()) return false

  await invalidateResources(queryClient, [['setup']])
  const status = await queryClient.query({
    ...setupStatusQueryOptions(),
    staleTime: 0,
  })
  if (status.completed || status.currentStep !== null) return true

  clearSetupSecret()
  return false
}
