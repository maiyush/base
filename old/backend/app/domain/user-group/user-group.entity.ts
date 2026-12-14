import { SYSTEM_GROUP_SLUGS, UserRoles } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  UserGroupChangeError,
  UserGroupCreateError,
  UserGroupNotTrashedError,
  UserGroupOwnError,
  UserGroupProtectedError,
  UserGroupReferenceError,
  UserGroupReferenceField,
  UserGroupRemoveError,
  UserGroupSlugError,
  UserGroupTrashError,
} from './user-group.errors'

export type UserGroupProps = {
  readonly id: string
  name: string
  readonly slug: string
  description: string | null
  /** Ids of the permissions granted directly. */
  permissions: string[]
  /** Ids of the groups this one encompasses: members inherit their access. */
  encompasses: string[]
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new group is born with; the slug comes from the name. */
export type UserGroupCreateInput = {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly description: string | null
  readonly permissions: ReadonlyArray<string>
  readonly encompasses?: ReadonlyArray<string>
}

/** What the reference lists point to, read before the rule decides. */
type ReferenceContext = {
  /** The first list that names a missing or trashed id, or `null`. */
  readonly unknownReference: UserGroupReferenceField | null
  /** Slugs of the live groups `encompasses` names, in stored order. */
  readonly encompassedSlugs: ReadonlyArray<string>
}

export type UserGroupCreateContext = Merge<
  ReferenceContext,
  {
    /** Another group, trash included, already holds the slug. */
    readonly slugTaken: boolean
  }
>

/**
 * The `encompasses` edges of every live group, by id: the hierarchy a new
 * edge would join.
 */
export type UserGroupHierarchy = ReadonlyMap<string, ReadonlyArray<string>>

export type UserGroupChangeContext = Merge<
  ReferenceContext,
  { readonly hierarchy: UserGroupHierarchy }
>

/** An edit: each field present replaces the stored one. */
export type UserGroupChange = {
  readonly name?: string
  readonly description?: string | null
  readonly permissions?: ReadonlyArray<string>
  readonly encompasses?: ReadonlyArray<string>
}

/**
 * A user group: a named set of permissions that members hold, plus the groups
 * it encompasses (members inherit their access through the transitive
 * closure). The four system groups (`ROLE`) are fixed by the code; the rules
 * that protect them and the hierarchy live here. Persistence is the
 * `UserGroupRepository`; who belongs to a group is the `UserGroupService`.
 */
export class UserGroup {
  private constructor(private readonly props: UserGroupProps) {}

  /**
   * Does the slug belong to a system group? Normalizes before comparing: the
   * system slugs are upper case, and a custom one is stored lower case.
   */
  static isSystemSlug(slug: string): boolean {
    return SYSTEM_GROUP_SLUGS.has(slug.toUpperCase())
  }

  /**
   * A group's name slugifies to lower case, so "Master" gives `master`: it
   * would not collide with the system `MASTER` by slug, but every privilege
   * check compares upper case and would take it as one.
   */
  static create(
    input: UserGroupCreateInput,
    context: UserGroupCreateContext,
  ): Either<UserGroupCreateError, UserGroup> {
    if (UserGroup.isSystemSlug(input.slug))
      return left({ code: 'USER_GROUP_SLUG_RESERVED' })

    // Taken counts the trash too: restoring a group from there would leave
    // two with the same slug, and the capability closure resolves by slug.
    if (context.slugTaken) return left({ code: 'USER_GROUP_SLUG_TAKEN' })

    if (input.permissions.length === 0)
      return left({ code: 'USER_GROUP_PERMISSIONS_REQUIRED' })

    const references = UserGroup.referencesRefusal(context)
    if (references) return left(references)

    return right(
      new UserGroup({
        id: input.id,
        name: input.name,
        slug: input.slug,
        description: input.description,
        permissions: [...input.permissions],
        encompasses: [...(input.encompasses ?? [])],
        trashed: false,
        trashedAt: null,
        createdAt: null,
        updatedAt: null,
      }),
    )
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: UserGroupProps): UserGroup {
    return new UserGroup({ ...props })
  }

  /**
   * A reference list must name only live records: a trashed group in
   * `encompasses` escaped the grant check (the closure skips the trash) and,
   * once restored, handed over what the actor did not hold. And no list may
   * reach a system group: the closure of `encompasses` is exactly what the
   * privilege checks read, so one edge to MASTER made every member a super
   * admin.
   */
  private static referencesRefusal(
    context: ReferenceContext,
  ): UserGroupReferenceError | null {
    if (context.unknownReference)
      return {
        code: 'USER_GROUP_REFERENCE_NOT_FOUND',
        field: context.unknownReference,
      }

    for (const slug of context.encompassedSlugs) {
      const role = UserRoles.ofSlug(slug)
      if (role) return { code: 'USER_GROUP_ENCOMPASSES_SYSTEM', role }
    }

    return null
  }

  /** A system group's metadata and hierarchy follow the code, not the screen. */
  ensureEditable(): Either<UserGroupProtectedError, UserGroup> {
    if (UserGroup.isSystemSlug(this.props.slug))
      return left({ code: 'USER_GROUP_SYSTEM_PROTECTED' })
    return right(this)
  }

  /**
   * Nobody edits a group of their own closure (`actorGroups`): with the right
   * to manage groups, adding a permission to it promoted the actor in the
   * same request. The installation MASTER is not asked (`null`).
   */
  ensureNotHeldBy(
    actorGroups: ReadonlySet<string> | null,
  ): Either<UserGroupOwnError, UserGroup> {
    if (actorGroups && actorGroups.has(this.props.id))
      return left({ code: 'USER_GROUP_OWN_GROUP' })
    return right(this)
  }

  /**
   * The permissions an edit adds. Keeping what the group already holds is
   * not a grant: refusing it would block renaming a group stronger than the
   * actor.
   */
  addedPermissions(next: ReadonlyArray<string>): string[] {
    const held = new Set(this.props.permissions)
    return next.filter((id) => !held.has(id))
  }

  /** The groups an edit starts to encompass; the ones it had are no grant. */
  addedEncompasses(next: ReadonlyArray<string>): string[] {
    const held = new Set(this.props.encompasses)
    return next.filter((id) => !held.has(id))
  }

  /**
   * Out to the trash or for good: never a system group, and never one that
   * still has members (an account or a workspace membership), or they would
   * keep pointing to a group that left.
   */
  ensureRemovable(context: {
    readonly hasMembers: boolean
  }): Either<UserGroupRemoveError, UserGroup> {
    if (UserGroup.isSystemSlug(this.props.slug))
      return left({ code: 'USER_GROUP_SYSTEM_PROTECTED' })
    if (context.hasMembers) return left({ code: 'USER_GROUP_HAS_MEMBERS' })
    return right(this)
  }

  /** Back from the trash only while no live group holds the slug. */
  ensureSlugFree(context: {
    readonly slugTaken: boolean
  }): Either<UserGroupSlugError, UserGroup> {
    if (context.slugTaken) return left({ code: 'USER_GROUP_SLUG_TAKEN' })
    return right(this)
  }

  /**
   * Applies an edit. A group keeps at least one permission; the reference
   * lists follow the rules of `create`; and the hierarchy stays a DAG: a group
   * neither encompasses itself nor closes a cycle, because members inherit
   * through the transitive closure.
   */
  change(
    changes: UserGroupChange,
    context: UserGroupChangeContext,
  ): Either<UserGroupChangeError, UserGroup> {
    if (changes.permissions && changes.permissions.length === 0)
      return left({ code: 'USER_GROUP_PERMISSIONS_REQUIRED' })

    const references = UserGroup.referencesRefusal(context)
    if (references) return left(references)

    if (changes.encompasses) {
      if (changes.encompasses.includes(this.props.id))
        return left({ code: 'USER_GROUP_SELF_REFERENCE' })
      if (this.isReachedFrom(changes.encompasses, context.hierarchy))
        return left({ code: 'USER_GROUP_CYCLE' })
      this.props.encompasses = [...changes.encompasses]
    }

    if (changes.name !== undefined) this.props.name = changes.name
    if (changes.description !== undefined)
      this.props.description = changes.description
    if (changes.permissions) this.props.permissions = [...changes.permissions]

    return right(this)
  }

  /**
   * Does walking `encompasses` from `from` reach this group? With `from` as
   * the new edges of this group, that is a cycle; with `from` as the groups
   * of an account, that is inheriting this group's access. The walk stops on
   * this group, so its own edges never matter.
   */
  isReachedFrom(
    from: ReadonlyArray<string>,
    hierarchy: UserGroupHierarchy,
  ): boolean {
    const visited = new Set<string>()
    const queue = [...from]

    while (queue.length > 0) {
      const current = queue.shift()
      if (current === undefined) continue
      if (current === this.props.id) return true
      if (visited.has(current)) continue
      visited.add(current)
      queue.push(...(hierarchy.get(current) ?? []))
    }

    return false
  }

  sendToTrash(at: Date): Either<UserGroupTrashError, UserGroup> {
    if (this.props.trashed) return left({ code: 'USER_GROUP_ALREADY_TRASHED' })

    this.props.trashed = true
    this.props.trashedAt = at
    return right(this)
  }

  restoreFromTrash(): Either<UserGroupNotTrashedError, UserGroup> {
    if (!this.props.trashed) return left({ code: 'USER_GROUP_NOT_TRASHED' })

    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /** A live group goes away for good only through the trash. */
  ensurePurgeable(): Either<UserGroupNotTrashedError, UserGroup> {
    if (!this.props.trashed) return left({ code: 'USER_GROUP_NOT_TRASHED' })
    return right(this)
  }

  get id(): string {
    return this.props.id
  }

  get slug(): string {
    return this.props.slug
  }

  get permissions(): ReadonlyArray<string> {
    return this.props.permissions
  }

  get encompasses(): ReadonlyArray<string> {
    return this.props.encompasses
  }

  snapshot(): Readonly<UserGroupProps> {
    return { ...this.props }
  }
}
