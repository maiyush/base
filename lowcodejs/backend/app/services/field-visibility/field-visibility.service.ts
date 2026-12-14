import { PERMISSION_TARGET, TABLE_PERMISSION } from '@lowcodejs/shared'
import type { Field, User } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { UserRepository } from '#repositories/user/user.repository'
import PermissionService from '#services/permission/permission.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

export type FieldVisibilityContext = 'list' | 'form' | 'detail'

export type FieldVisibilityInput = {
  readonly fields: Field[]
  readonly context: FieldVisibilityContext
  // Visitante => undefined/null.
  readonly userId?: string | null
  // Privilege signals coming from TableAccessMiddleware (request.ownership).
  readonly isOwner?: boolean
  readonly isAdministrator?: boolean
}

/**
 * Who sees which field, in which context (list, form, detail).
 *
 * It left the `FieldService` facade, which joined three unrelated
 * subjects: **value** (read, coerce, format — the codec), **visibility**
 * (this: authorization by group binding) and **trash** (state transition
 * of the field itself). Whoever projects a row has nothing to do with whoever converts
 * a field value to CSV.
 */
@Service()
export default class FieldVisibilityService {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly permission: PermissionService,
    private readonly users: UserRepository,
  ) {}

  /**
   * Slugs of the NON-native fields that must stay hidden in the context for the
   * user. Empty when the user is privileged (MASTER/ADMINISTRATOR/owner/
   * table admin). Evaluates the `field.permissions[context]` binding
   * (PUBLIC allows, NOBODY hides, GROUP allows if the group is in the user
   * closure) with fallback to the legacy boolean `showIn*` when the field does not have
   * the new map yet.
   */
  async hiddenSlugs(input: FieldVisibilityInput): Promise<Set<string>> {
    const hidden = new Set<string>()

    // Table owner/admin (TableAccessMiddleware signals): nothing hidden.
    if (input.isOwner || input.isAdministrator) return hidden

    // Native fields (_id, creator, createdAt, trashed...) are never hidden:
    // they are structural.
    const candidates: Field[] = []
    for (const field of input.fields) {
      if (!field.native) candidates.push(field)
    }

    if (candidates.length === 0) return hidden

    // Loads the user once: needed both for the privilege (group
    // closure) and for the GROUP bindings.
    let user: User | null = null
    if (input.userId) {
      user = await this.users.findActiveView(input.userId)
    }

    // Privileged (MASTER/ADMINISTRATOR in the group closure): nothing hidden.
    if (await this.userGroup.isPrivileged(user)) return hidden

    // Only resolves the group/capability closure when some context binding
    // is GROUP (intersection: needs the group in the closure AND the VIEW_FIELD capability).
    let groupIds = new Set<string>()
    let capabilities = new Set<string>()
    if (this.needsGroupResolution(candidates, input.context)) {
      groupIds = await this.userGroup.resolveUserGroupIds(user)
      capabilities = await this.userGroup.resolveCapabilities(user)
    }

    for (const field of candidates) {
      if (!this.isFieldVisible(field, input.context, groupIds, capabilities)) {
        hidden.add(field.slug)
      }
    }

    return hidden
  }

  /**
   * Removes from `target` the keys listed in `hidden`. Used both to
   * project rows in the response (list/detail) and to discard writes to
   * hidden fields in the form (form).
   */
  project<T extends object>(target: T, hidden: Set<string>): T {
    if (hidden.size === 0) return target

    for (const slug of hidden) {
      if (this.hasKey(target, slug)) delete target[slug]
    }

    return target
  }

  // Narrows the arbitrary key to the target `keyof`, for the `delete` without
  // an assertion. Presence is already guaranteed by the guard itself.
  private hasKey<T extends object>(
    target: T,
    key: string,
  ): key is keyof T & string {
    return key in target
  }

  private needsGroupResolution(
    fields: Field[],
    context: FieldVisibilityContext,
  ): boolean {
    for (const field of fields) {
      if (field.permissions?.[context]?.kind === PERMISSION_TARGET.GROUP) {
        return true
      }
    }

    return false
  }

  /**
   * Without a binding the field stays **hidden**; GROUP requires the intersection with
   * VIEW_FIELD, like the table actions.
   *
   * The default was `true`. A field without a binding for a context showed up for
   * everyone, and the absence happens by itself: the map is per context
   * (`list`/`form`/`detail`), so a new context or a binding that was never
   * written opened the field without anyone deciding. Native fields and table owner/admin
   * leave before this and are not affected.
   *
   * A field with **no** map at all (`permissions: null`) is something else: it is what the
   * model writes when creation does not send the map, and that is how the
   * forum and row-access fields are born. That one counts as PUBLIC in all three contexts;
   * hidden, it vanished even from the response to its own author.
   */
  private isFieldVisible(
    field: Field,
    context: FieldVisibilityContext,
    groupIds: Set<string>,
    capabilities: Set<string>,
  ): boolean {
    if (!field.permissions) return true
    return this.permission.bindingAllows(field.permissions[context], {
      groupIds,
      capabilities,
      requiredCapability: TABLE_PERMISSION.VIEW_FIELD,
      whenAbsent: false,
    })
  }
}
