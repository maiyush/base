import { PERMISSION_TARGET, ROLE, TABLE_PERMISSION } from '#/lib/entity'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserShowResponse,
  FieldPermissions,
  PermissionBinding,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

export type FieldContext = 'list' | 'form' | 'detail'

/**
 * The toggle of the field management screen. It lives here, and not in the
 * component context, because three modules translated this key into `FieldContext`,
 * each with its own copy of the map.
 */
export type VisibilityKey =
  'showInFilter' | 'showInForm' | 'showInDetail' | 'showInList'

/** The three bindings, new on every call (they go into state and payload). */
export function publicBinding(): PermissionBinding {
  return { kind: PERMISSION_TARGET.PUBLIC, group: null }
}

export function nobodyBinding(): PermissionBinding {
  return { kind: PERMISSION_TARGET.NOBODY, group: null }
}

export function groupBinding(groupId: string | null): PermissionBinding {
  return { kind: PERMISSION_TARGET.GROUP, group: groupId }
}

// Field visibility binding from a flag (visible = PUBLIC,
// hidden = NOBODY). Mirrors the backend helper.
function fieldVisibilityBinding(visible: boolean): PermissionBinding {
  if (visible) return publicBinding()
  return nobodyBinding()
}

// Builds the field permissions map per context (list/form/detail) from
// boolean flags. Useful when creating fields programmatically on the client.
export function buildFieldPermissions(
  list: boolean,
  form: boolean,
  detail: boolean,
): FieldPermissions {
  return {
    list: fieldVisibilityBinding(list),
    form: fieldVisibilityBinding(form),
    detail: fieldVisibilityBinding(detail),
  }
}

/**
 * Transitive closure of the **account** groups (installation): main group +
 * additional + included (`encompasses`).
 *
 * Private on purpose. It only serves `isPrivileged`/`isMaster`, which ask about
 * a property of the account. It was exported and used as the gating closure, but
 * inside a workspace the account is the wrong plane: the one that answers that is
 * `profile.groupIds`, resolved by the server on the current plane
 * (`hooks/use-plane-access.ts`).
 */
function resolveUserGroupIds(
  user: AdministratorUserShowResponse | null,
  allGroups: Array<AdministratorUserGroupShowResponse>,
): Set<string> {
  const visited = new Set<string>()
  if (!user) return visited

  const byId = new Map(allGroups.map((group) => [group._id, group]))

  const queue: Array<string> = []
  if (user.group?._id) queue.push(user.group._id)
  for (const group of user.groups ?? []) {
    if (group?._id) queue.push(group._id)
  }

  while (queue.length > 0) {
    const id = queue.shift()
    if (!id) continue
    if (visited.has(id)) continue

    visited.add(id)

    const group = byId.get(id)
    if (!group) continue

    for (const encompassedId of group.encompasses ?? []) {
      if (!visited.has(encompassedId)) queue.push(encompassedId)
    }
  }

  return visited
}

/**
 * Some account group has a slug that matches `matches`.
 *
 * Fast path first: the direct groups already come with the slug populated on the
 * user, so the main or additional group does not depend on the full group list
 * having loaded. Then the transitive closure: a custom group may
 * include the group being looked for.
 */
function anyGroupSlug(
  user: AdministratorUserShowResponse | null,
  allGroups: Array<AdministratorUserGroupShowResponse>,
  matches: (slug: string | null | undefined) => boolean,
): boolean {
  if (!user) return false

  if (matches(user.group?.slug)) return true
  for (const group of user.groups ?? []) {
    if (matches(group?.slug)) return true
  }

  const byId = new Map(allGroups.map((group) => [group._id, group]))
  for (const id of resolveUserGroupIds(user, allGroups)) {
    if (matches(byId.get(id)?.slug)) return true
  }

  return false
}

function isPrivilegedSlug(slug: string | null | undefined): boolean {
  // Uppercase mirrors the backend role derivation (slug.toUpperCase()): the
  // seed system groups use the MASTER/ADMINISTRATOR slug.
  const normalized = slug?.toUpperCase()
  return normalized === ROLE.MASTER || normalized === ROLE.ADMINISTRATOR
}

/**
 * A privileged user (full access on the client; the backend reconfirms): some
 * group of the closure (`{group} ∪ groups` following `encompasses`) has the MASTER or
 * ADMINISTRATOR slug. Single source of truth on the frontend; it replaces the
 * checks scattered through `user.group?.slug`, which only saw the main group and
 * ignored additional/included groups. Mirrors the backend `isPrivileged`.
 */
export function isPrivileged(
  user: AdministratorUserShowResponse | null,
  allGroups: Array<AdministratorUserGroupShowResponse>,
): boolean {
  return anyGroupSlug(user, allGroups, isPrivilegedSlug)
}

/**
 * A MASTER user by the group closure (MASTER slug on the main, additional
 * or included group). For gates restricted to MASTER (e.g. permanent deletion),
 * keeping the master-only semantics but fixing the closure. Mirrors the backend
 * `isMaster`.
 */
export function isMaster(
  user: AdministratorUserShowResponse | null,
  allGroups: Array<AdministratorUserGroupShowResponse>,
): boolean {
  return anyGroupSlug(
    user,
    allGroups,
    (slug) => slug?.toUpperCase() === ROLE.MASTER,
  )
}

/**
 * Evaluates whether the user (represented by the group closure) satisfies a binding.
 *
 * An **absent binding hides**, it does not show. It was the opposite ("absent =
 * legacy behavior, visible"), and the server changed along (`whenAbsent:
 * false` in `menu.service` and `field-visibility.service`). This function is its
 * mirror: diverging here would make the screen show an item the API refuses, or
 * worse, give the impression that the field is protected when it is not.
 *
 * Migrations 10/11/38 stamped the legacy data and every new field is born with a
 * binding, so the reach is whatever escaped that. PUBLIC = everyone. NOBODY =
 * nobody. GROUP = must have the group in the closure.
 */
export function userSatisfiesBinding(
  binding: PermissionBinding | null | undefined,
  userGroupIds: Set<string>,
): boolean {
  if (!binding) return false
  if (binding.kind === PERMISSION_TARGET.PUBLIC) return true
  if (binding.kind === PERMISSION_TARGET.GROUP) {
    return Boolean(binding.group && userGroupIds.has(binding.group))
  }
  return false
}

/**
 * Layout presence of the field in a context, independent of the user: the field is
 * part of the list/form/detail when the binding is NOT NOBODY (hidden for
 * everyone). It replaces the old showInList/showInForm/showInDetail booleans in the
 * rendering/layout code. No binding = present.
 */
export function isFieldShownInContext(
  field: WorkspaceFieldShowResponse,
  context: FieldContext,
): boolean {
  // No map at all (`permissions: null`) counts as PUBLIC, like the backend
  // `FieldVisibilityService`: the field the API created without the map.
  if (!field.permissions) return true
  const binding = field.permissions[context]
  // Same convention as `userSatisfiesBinding` and the server: absent hides.
  if (!binding) return false
  return binding.kind !== PERMISSION_TARGET.NOBODY
}

/**
 * Visibility of a field in a context (list/form/detail) considering
 * the group binding. NOBODY = hidden for everyone. PUBLIC = everyone. GROUP =
 * intersection (group member AND VIEW_FIELD capability in the closure); privileged users
 * (MASTER/ADMINISTRATOR) also see it. No binding **hides**, as in the backend
 * `FieldVisibilityService`, which moved to `whenAbsent: false`.
 */
export function isFieldVisibleInContext(
  field: WorkspaceFieldShowResponse,
  context: FieldContext,
  userGroupIds: Set<string>,
  privileged: boolean,
  capabilities: Set<string>,
): boolean {
  // No map at all (`permissions: null`) counts as PUBLIC, like the backend
  // `FieldVisibilityService`: the field the API created without the map.
  if (!field.permissions) return true
  const binding = field.permissions[context]
  if (!binding) return false

  if (binding.kind === PERMISSION_TARGET.NOBODY) return false
  if (binding.kind === PERMISSION_TARGET.PUBLIC) return true
  if (privileged) return true
  if (!capabilities.has(TABLE_PERMISSION.VIEW_FIELD)) return false
  return userSatisfiesBinding(binding, userGroupIds)
}

/**
 * The visibility context each toggle of the fields screen governs.
 * `showInFilter` is left out: it is its own boolean, not a binding.
 */
export const CONTEXT_BY_VISIBILITY_KEY: Partial<
  Record<VisibilityKey, FieldContext>
> = {
  showInList: 'list',
  showInForm: 'form',
  showInDetail: 'detail',
}

/**
 * Translates the toggle (show/hide) into the field payload override:
 * `showInFilter` stays boolean; list/form/detail become a PUBLIC (visible) or
 * NOBODY (hidden) binding in the `permissions` map.
 *
 * It lived copied in `use-table-field-management` and `use-group-field-management`.
 */
export function buildVisibilityOverride(
  field: WorkspaceFieldShowResponse,
  visibilityKey: VisibilityKey,
  newValue: boolean,
): Partial<WorkspaceFieldShowResponse> {
  if (visibilityKey === 'showInFilter') {
    return { showInFilter: newValue }
  }

  const context = CONTEXT_BY_VISIBILITY_KEY[visibilityKey]
  if (!context) return {}

  const base = field.permissions ?? buildFieldPermissions(true, true, true)

  return {
    permissions: { ...base, [context]: fieldVisibilityBinding(newValue) },
  }
}
