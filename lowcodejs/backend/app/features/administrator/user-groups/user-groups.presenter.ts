import type { Group } from '@lowcodejs/shared'

import type { Paginated } from '#core/response'

/** The group as the API answers it: without `grantedByDefault`, a seed marker. */
export type UserGroupView = Omit<Group, 'grantedByDefault'>

/**
 * Group read models → the response shapes of the group actions. Field by
 * field: a column added to the document is not published until it is named
 * here.
 */
export class UserGroupPresenter {
  static show(group: Group): UserGroupView {
    return {
      _id: group._id,
      name: group.name,
      slug: group.slug,
      description: group.description,
      permissions: group.permissions,
      encompasses: group.encompasses,
      trashed: group.trashed,
      trashedAt: group.trashedAt,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    }
  }

  static list(groups: ReadonlyArray<Group>): UserGroupView[] {
    return groups.map((group) => UserGroupPresenter.show(group))
  }

  static paginated(page: Paginated<Group>): Paginated<UserGroupView> {
    return { data: UserGroupPresenter.list(page.data), meta: page.meta }
  }
}
