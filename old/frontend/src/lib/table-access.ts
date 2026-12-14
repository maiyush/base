import type { TABLE_PERMISSION } from '#/lib/entity'
import { PERMISSION_TARGET, TABLE_PROFILE } from '#/lib/entity'
import { userSatisfiesBinding } from '#/lib/permission'
import { refId } from '#/lib/populated-ref'
import type { ValueOf, WorkspaceTableShowResponse } from '@lowcodejs/shared'

/**
 * The access judgment on a table, without React: `useTablePermission` uses it
 * in render, and `requireTableAction` (`lib/menu/require-area.ts`) in
 * `beforeLoad`. It lived inside the hook, and with that `lib/` imported from `hooks/`.
 */

/** The table actions: the same vocabulary as the binding (`TABLE_PERMISSION`). */
export type TableAction = ValueOf<typeof TABLE_PERMISSION>

/**
 * The user's access on the current plane, already resolved.
 *
 * It exists separate from the hook because the same judgment is made outside render: the
 * `beforeLoad` of the table configuration routes (`lib/menu/require-area.ts`)
 * reads the same data from the QueryClient cache. Two copies of the rule would diverge.
 */
export type TableAccess = {
  userId: string | undefined
  /** Group closure of the current plane, for the `GROUP` binding. */
  groupIds: Set<string>
  /** Closure capabilities, for the action intersection. */
  capabilities: Set<string>
  /** MASTER or ADMINISTRATOR. */
  privileged: boolean
}

/**
 * What each guest role grants, per action: mirror of
 * `TABLE_PROFILE_MATRIX` (`backend/app/core/entity/table.entity.ts`).
 *
 * `true` covers the backend ALLOW and OWN: "only own rows" is checked
 * per row there, and here the gate is a screen one. `false` is DENY, which the action
 * binding can still allow; that is what `PermissionService` does.
 *
 * Without this the ADMIN member got everything (including "Editar tabela", which the API
 * denies) and EDITOR/CONTRIBUTOR fell only to the binding, which on a private table denies
 * the record creation the role grants.
 */
const PROFILE_GRANTS: Record<
  ValueOf<typeof TABLE_PROFILE>,
  Partial<Record<TableAction, boolean>>
> = {
  [TABLE_PROFILE.OWNER]: {
    CREATE_TABLE: true,
    REMOVE_TABLE: true,
    VIEW_TABLE: true,
    UPDATE_TABLE: true,
    CREATE_FIELD: true,
    UPDATE_FIELD: true,
    REMOVE_FIELD: true,
    VIEW_FIELD: true,
    CREATE_ROW: true,
    UPDATE_ROW: true,
    REMOVE_ROW: true,
    VIEW_ROW: true,
    EXPORT_ROW_CSV: true,
    IMPORT_ROW_CSV: true,
  },
  [TABLE_PROFILE.ADMIN]: {
    VIEW_TABLE: true,
    CREATE_FIELD: true,
    UPDATE_FIELD: true,
    REMOVE_FIELD: true,
    VIEW_FIELD: true,
    CREATE_ROW: true,
    UPDATE_ROW: true,
    REMOVE_ROW: true,
    VIEW_ROW: true,
    EXPORT_ROW_CSV: true,
    IMPORT_ROW_CSV: true,
  },
  [TABLE_PROFILE.EDITOR]: {
    VIEW_TABLE: true,
    CREATE_ROW: true,
    UPDATE_ROW: true,
    REMOVE_ROW: true,
    VIEW_ROW: true,
    EXPORT_ROW_CSV: true,
    IMPORT_ROW_CSV: true,
  },
  [TABLE_PROFILE.CONTRIBUTOR]: {
    VIEW_TABLE: true,
    CREATE_ROW: true,
    // OWN on the backend: only own rows, checked there.
    UPDATE_ROW: true,
    REMOVE_ROW: true,
    VIEW_ROW: true,
    EXPORT_ROW_CSV: true,
    IMPORT_ROW_CSV: true,
  },
  [TABLE_PROFILE.VIEWER]: {
    VIEW_TABLE: true,
    VIEW_ROW: true,
    EXPORT_ROW_CSV: true,
  },
}

/** Table owner: direct `owner` or a member with the OWNER role. */
export function isTableOwner(
  table: WorkspaceTableShowResponse | undefined,
  userId: string | undefined,
): boolean {
  if (!table || !userId) return false

  // `owner` may come missing/null (freshly created table or a response without
  // populate). Never dereference it directly, or it blows up in render.
  if (table.owner && refId(table.owner) === userId) return true

  return hasMemberProfile(table, userId, TABLE_PROFILE.OWNER)
}

export function isTableAdmin(
  table: WorkspaceTableShowResponse | undefined,
  userId: string | undefined,
): boolean {
  if (!table || !userId) return false
  return hasMemberProfile(table, userId, TABLE_PROFILE.ADMIN)
}

function hasMemberProfile(
  table: WorkspaceTableShowResponse,
  userId: string,
  profile: ValueOf<typeof TABLE_PROFILE>,
): boolean {
  return Boolean(
    table.members?.some(
      (member) => member.user === userId && member.profile === profile,
    ),
  )
}

/**
 * Who changes a guest's owner and role: the owner or a privileged user.
 * Mirrors the backend `actorCanAssign` of `Table.assignAccess`, which ignores the
 * role and refuses the owner change coming from any other table editor.
 */
export function canAssignTableAccess(
  table: WorkspaceTableShowResponse | undefined,
  access: TableAccess,
): boolean {
  if (access.privileged) return true
  return isTableOwner(table, access.userId)
}

/**
 * Is the action allowed on this table?
 *
 * UX gating, in the same order as `PermissionService.checkTableAccess`. The
 * backend is the source of truth and enforces everything (including "only own
 * rows" for contributor):
 *
 * 1. Privileged (MASTER/ADMINISTRATOR) or owner -> everything.
 * 2. Member: the role grants the action (`PROFILE_GRANTS`) -> allowed.
 * 3. Otherwise -> evaluates the action binding against the group closure
 *    (`table.permissions[action]`: PUBLIC allows, GROUP requires the global
 *    capability **and** the group in the closure, NOBODY/absent denies).
 */
export function canTableAction(
  table: WorkspaceTableShowResponse | undefined,
  access: TableAccess,
  action: TableAction,
): boolean {
  if (access.privileged) return true
  if (isTableOwner(table, access.userId)) return true

  const member = table?.members?.find(
    (candidate) => candidate.user === access.userId,
  )
  // A collaborator (EDITOR, CONTRIBUTOR, VIEWER) meets the global capability,
  // like the group binding; the table ADMIN does not (mirrors the backend, decision #65).
  if (
    member &&
    PROFILE_GRANTS[member.profile][action] &&
    (member.profile === TABLE_PROFILE.ADMIN || access.capabilities.has(action))
  )
    return true

  // Without the permissions map (table not backfilled yet): privileged only.
  if (!table?.permissions) return false

  const binding = table.permissions[action]
  // Absent => denied (mirrors the backend, which denies an action without a binding).
  if (!binding) return false

  // PUBLIC allows everyone (including visitors), without requiring a capability.
  if (binding.kind === PERMISSION_TARGET.PUBLIC) return true

  // Intersection (mirrors the backend): GROUP requires the action global capability in the
  // group closure AND the binding group in the closure.
  if (!access.capabilities.has(action)) return false

  return userSatisfiesBinding(binding, access.groupIds)
}
