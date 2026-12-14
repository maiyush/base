import { useSession } from '#/hooks/use-session'
import type { FieldContext } from '#/lib/permission'
import { isFieldVisibleInContext } from '#/lib/permission'
import {
  canAssignTableAccess,
  canTableAction,
  isTableAdmin,
  isTableOwner,
} from '#/lib/table-access'
import type { TableAccess, TableAction } from '#/lib/table-access'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { usePlaneAccess } from './use-plane-access'

type UseTablePermissionResult = {
  isOwner: boolean
  isAdmin: boolean
  isOwnerOrAdmin: boolean
  /** Changes the owner and the guests' role (owner or privileged). */
  canAssignAccess: boolean
  can: (action: TableAction) => boolean
  /**
   * Deletes a row for good (trash: delete permanently, empty): MASTER only,
   * like the API (USER-FLOWS, roles). REMOVE_ROW only sends to the trash.
   */
  canPurgeRow: boolean
  isLoading: boolean
}

export function useTablePermission(
  table: WorkspaceTableShowResponse | undefined,
): UseTablePermissionResult {
  const auth = useSession()
  const { groupIds, capabilities, privileged, master, isLoading } =
    usePlaneAccess()

  const userId = auth.user?._id

  const isOwner = isTableOwner(table, userId)

  const isAdmin = isTableAdmin(table, userId)

  const isOwnerOrAdmin = isOwner || isAdmin

  const access: TableAccess = { userId, groupIds, capabilities, privileged }
  const can = (action: TableAction): boolean =>
    canTableAction(table, access, action)

  const canAssignAccess = canAssignTableAccess(table, {
    userId,
    groupIds,
    capabilities,
    privileged,
  })

  return {
    isOwner,
    isAdmin,
    isOwnerOrAdmin,
    canAssignAccess,
    can,
    canPurgeRow: master && can('REMOVE_ROW'),
    isLoading,
  }
}

/**
 * Hook to check permissions without a specific table (e.g. CREATE_TABLE)
 * Uses only the user's group permissions
 */
export function usePermission(): {
  can: (action: TableAction) => boolean
  isLoading: boolean
} {
  const { capabilities, privileged, isLoading } = usePlaneAccess()

  const can = (action: TableAction): boolean => {
    // Privileged (MASTER/ADMINISTRATOR in the closure) has full access.
    if (privileged) return true

    // TableAction == permission slug (UPPER_SNAKE), same as the backend.
    return capabilities.has(action)
  }

  return { can, isLoading }
}

/**
 * Decides whether a field is visible to the current user in a context (list,
 * form or detail), honoring the field's group binding. MASTER and
 * ADMINISTRATOR see fields granted to groups; NOBODY fields stay hidden
 * for everyone. The group closure comes from the current plane (`usePlaneAccess`).
 */
export function useFieldVisibility(): {
  isFieldVisible: (
    field: WorkspaceFieldShowResponse,
    context: FieldContext,
  ) => boolean
} {
  const { groupIds, privileged, capabilities } = usePlaneAccess()

  const isFieldVisible = (
    field: WorkspaceFieldShowResponse,
    context: FieldContext,
  ): boolean =>
    isFieldVisibleInContext(field, context, groupIds, privileged, capabilities)

  return { isFieldVisible }
}
