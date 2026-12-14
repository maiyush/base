import type { UserMetadataGroup as UserMetadataGroupRecord } from '@lowcodejs/shared'

import type { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'

/**
 * The metadata groups of the installation (`domain.md` §5). They are not
 * scoped: the user they extend lives in the installation. Every read leaves the
 * trash out.
 */
export abstract class UserMetadataGroupRepository {
  /** A fresh id for `UserMetadataGroup.create`. */
  abstract nextId(): string

  abstract findActiveById(id: string): Promise<UserMetadataGroup | null>

  /** Every live group, by position then name. */
  abstract listActive(): Promise<UserMetadataGroup[]>

  /** Does another live group hold the slug? `exceptId` is the group itself. */
  abstract slugTaken(slug: string, exceptId?: string): Promise<boolean>

  /** The live group as the response shows it. */
  abstract detail(id: string): Promise<UserMetadataGroupRecord | null>

  /** Every live group as the response shows it, by position then name. */
  abstract listActiveView(): Promise<UserMetadataGroupRecord[]>

  abstract create(group: UserMetadataGroup): Promise<void>

  /** Writes the state of the group: name, fields, position, trash. */
  abstract save(group: UserMetadataGroup): Promise<void>
}
