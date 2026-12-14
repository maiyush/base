import * as React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'

/**
 * What the whole bar shares.
 *
 * `isTrashView` and `canDelete` stay here because whoever declares them is the screen and whoever
 * decides to show are the buttons — without a context, each call site repeated the same
 * `{!isTrashView && ...}` around each action.
 */
export type BulkActionBarContextValue = {
  readonly selectedCount: number
  /** In the trash restore and delete show; outside it, send to trash. */
  readonly isTrashView: boolean
  /** Only MASTER deletes permanently; `false` hides the whole action. */
  readonly canDelete: boolean
}

const BulkActionBarContext =
  React.createContext<BulkActionBarContextValue | null>(null)

export const BulkActionBarProvider = BulkActionBarContext.Provider

export function useBulkActionBarContext(
  consumer: string,
): BulkActionBarContextValue {
  return useRequiredContext(BulkActionBarContext, consumer, 'BulkActionBar')
}
