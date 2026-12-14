import type { User as UserRecord, Merge } from '@lowcodejs/shared'

import type { User, UserStatus } from '#domain/user/user.entity'

/**
 * The stored path behind each `order-*` of the account listing and export.
 * Each use-case closes the map with `satisfies Record<OrderParam<Payload>, string>`.
 */
export const USER_SORT_PATH = {
  'order-name': 'name',
  'order-email': 'email',
  'order-group': 'group.name',
  'order-status': 'status',
  'order-created-at': 'createdAt',
} as const

export type UserSortDirection = 'asc' | 'desc'

/** The filter of the account listing and its CSV export. */
export type UserListCriteria = {
  readonly trashed: boolean
  readonly status?: string
  /** Matches name or e-mail, accent-insensitive. */
  readonly search?: string
  /** The cut of the plane (the workspace members); `null` does not cut. */
  readonly memberIds: ReadonlyArray<string> | null
}

/** A page of the listing, sorted by stored paths (`group.name` included). */
export type UserPageCriteria = Merge<
  UserListCriteria,
  {
    readonly sort: Readonly<Record<string, UserSortDirection>>
    readonly skip: number
    readonly limit: number
  }
>

/** The user picker: enabled live accounts among the members, by name. */
export type UserLookupCriteria = {
  readonly memberIds: ReadonlyArray<string>
  /** Matches the name only, accent-insensitive. */
  readonly search?: string
}

export type UserLookupPageCriteria = Merge<
  UserLookupCriteria,
  { readonly skip: number; readonly limit: number }
>

/** A recently created account, as the dashboard lists it. */
export type UserRecent = {
  readonly _id: string
  readonly name: string
  readonly createdAt: Date
}

/** A demo account the seeder keeps in place, matched by e-mail. */
export type UserProvision = {
  readonly name: string
  readonly email: string
  /** The password hash. */
  readonly password: string
  readonly status: UserStatus
  readonly group: string
}

/**
 * The accounts of the installation (`domain.md` §5); the collection is not
 * scoped. Writing paths take and return the `User` entity (with the hash, which
 * only the entity carries); listing and detail return the response shape
 * (`UserRecord`, groups and their permissions loaded, no hash) straight from the
 * query. Every read leaves the trash out unless the method says otherwise.
 */
export abstract class UserRepository {
  /** A fresh id for `User.create`. */
  abstract nextId(): string

  abstract findActiveById(id: string): Promise<User | null>

  abstract findTrashedById(id: string): Promise<User | null>

  abstract findActiveByEmail(email: string): Promise<User | null>

  /**
   * Is the e-mail an account's, **trash included** (the `email_unique` index
   * is total): `'active'`, `'trashed'` or `null`. `exceptId` is the account
   * itself on an edit.
   */
  abstract emailTaken(
    email: string,
    exceptId?: string,
  ): Promise<'active' | 'trashed' | null>

  /** Does a live account hold the e-mail? */
  abstract activeEmailTaken(email: string): Promise<boolean>

  /**
   * Does a live account have this `_id` **or** e-mail? The USER_EXISTS rule
   * takes both forms in the same value; a malformed id falls to the e-mail.
   */
  abstract existsActiveByIdOrEmail(idOrEmail: string): Promise<boolean>

  /** Does a live account belong to the group, as main or additional? */
  abstract existsInGroup(groupId: string): Promise<boolean>

  /** Does a live account have the group as its **main** group? */
  abstract existsWithMainGroup(groupId: string): Promise<boolean>

  /** The oldest live account whose main group is `groupId`. */
  abstract firstIdWithMainGroup(groupId: string): Promise<string | null>

  abstract findActiveIdByEmail(email: string): Promise<string | null>

  /** A live account of the group, as main or additional. */
  abstract findActiveIdInGroup(groupId: string): Promise<string | null>

  /** The ids among `ids` that still exist, trash included. */
  abstract existingIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>>

  abstract create(user: User): Promise<void>

  /** Writes the account's state; `null` when it is gone. */
  abstract save(user: User): Promise<User | null>

  /** Deletes the account for good; `false` when it was already gone. */
  abstract deleteById(id: string): Promise<boolean>

  /**
   * Raises the account's session generation: every token issued before stops
   * being valid (the refresh reuse revokes the whole family this way).
   */
  abstract endSessions(id: string): Promise<void>

  /**
   * Sends the live accounts among `ids` to the trash and ends their sessions;
   * how many went.
   */
  abstract trash(ids: ReadonlyArray<string>, at: Date): Promise<number>

  /** Brings the trashed accounts among `ids` back; how many came. */
  abstract restore(ids: ReadonlyArray<string>): Promise<number>

  /** Deletes the trashed accounts among `ids` for good; how many went. */
  abstract delete(ids: ReadonlyArray<string>): Promise<number>

  /**
   * Sets the status of the live accounts among `ids`; `endSessions` raises
   * their generation in the same write. How many changed.
   */
  abstract changeStatus(
    ids: ReadonlyArray<string>,
    status: UserStatus,
    endSessions: boolean,
  ): Promise<number>

  /** Upserts each account by e-mail, live, with the given state. */
  abstract provision(accounts: ReadonlyArray<UserProvision>): Promise<void>

  /** The live account as every response brings it. */
  abstract findActiveView(id: string): Promise<UserRecord | null>

  /** The account as the detail shows it, trash included. */
  abstract detail(id: string): Promise<UserRecord | null>

  /** The live accounts of these ids. */
  abstract listActiveViews(ids: ReadonlyArray<string>): Promise<UserRecord[]>

  /**
   * The live **and enabled** accounts of these ids: a notification does not
   * reach a disabled account, a forum read does.
   */
  abstract listEnabledViews(ids: ReadonlyArray<string>): Promise<UserRecord[]>

  /** The trashed accounts among `ids`, or the whole trash for `null`. */
  abstract listTrashedViews(
    ids: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]>

  /** The ids in the trash. */
  abstract trashedIds(): Promise<string[]>

  /**
   * The live accounts that match a reference: `_id`, e-mail or name (case
   * insensitive). What a USER column of a CSV import holds. `within` limits to
   * the given ids (the workspace members); `null` does not limit.
   */
  abstract findActiveByReferences(
    references: ReadonlyArray<string>,
    within: ReadonlyArray<string> | null,
  ): Promise<UserRecord[]>

  /**
   * A page of the listing. `group` is a ref: sorting by its name sorts by the
   * installation group names, read unscoped.
   */
  abstract pageMatching(criteria: UserPageCriteria): Promise<UserRecord[]>

  abstract countMatching(criteria: UserListCriteria): Promise<number>

  abstract pageLookup(criteria: UserLookupPageCriteria): Promise<UserRecord[]>

  abstract countLookup(criteria: UserLookupCriteria): Promise<number>

  /** The newest accounts of the listing filter, by creation. */
  abstract recentMatching(
    criteria: UserListCriteria,
    limit: number,
  ): Promise<UserRecent[]>
}
