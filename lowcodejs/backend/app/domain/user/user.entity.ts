import { USER_STATUS } from '@lowcodejs/shared'
import type { UserMetadataValues, ValueOf } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { BASE_LOCALE, type Locale } from '#core/i18n'

import type {
  UserDeactivateSelfError,
  UserDeleteSelfError,
  UserEmailChangeError,
  UserGroupError,
  UserRestoreError,
  UserSessionError,
  UserTrashError,
  UserTrashSelfError,
} from './user.errors'

export type UserStatus = ValueOf<typeof USER_STATUS>

export type UserProps = {
  readonly id: string
  name: string
  email: string
  /**
   * The e-mail asked for and not yet confirmed from its own mailbox
   * (`backend.md` §5.7 item 7): it is not the login until `confirmEmailChange`.
   */
  pendingEmail: string | null
  /** The password hash; never the plain text, never in a response. */
  password: string
  status: UserStatus
  /** The installation group that defines the role; `null` on a legacy row. */
  group: string | null
  groups: string[]
  notificationsEnabled: boolean
  /** Raised to end every session issued before (`JWTPayload.sessionVersion`). */
  sessionVersion: number
  /** The account's language: token claims, e-mail and jobs (`i18n.md` §3). */
  locale: Locale
  /** Values of the metadata groups, by group slug and field slug. */
  metadata: UserMetadataValues
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new account is born with; the hash comes from the password service. */
export type UserCreateInput = {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly password: string
  readonly group: string | null | undefined
  readonly groups?: ReadonlyArray<string>
  /** The language of the account; the base one when absent. */
  readonly locale?: Locale
  readonly metadata?: UserMetadataValues
}

/** What the account management edit changes; absent fields stay. */
export type UserUpdateInput = {
  readonly name?: string
  readonly email?: string
  readonly group?: string
  readonly groups?: ReadonlyArray<string>
  readonly status?: UserStatus
  /** The hash of the new password. */
  readonly password?: string
}

/** A change of the account its owner is told about (`noticeableChanges`). */
export type UserNoticeableChange =
  | { readonly kind: 'PASSWORD' }
  | { readonly kind: 'EMAIL'; readonly email: string }
  | { readonly kind: 'STATUS'; readonly status: UserStatus }

/** What the owner edits on the profile. */
export type UserProfileInput = {
  readonly name: string
  readonly email: string
  readonly notificationsEnabled?: boolean
  readonly locale?: Locale
  /** The hash of the new password. */
  readonly password?: string
}

/**
 * An account of the installation. The rules of the record live here: the
 * main group it is born with, being enabled to hold a session, which change
 * ends the open sessions (a new password, the deactivation, a new e-mail on
 * the profile, the trash) and the trash itself. The hash comes from the
 * password service; persistence is the `UserRepository`.
 */
export class User {
  private constructor(private readonly props: UserProps) {}

  /** The main group is required: it defines the role in the token. */
  static requireGroup(
    group: string | null | undefined,
  ): Either<UserGroupError, string> {
    if (!group) return left({ code: 'USER_GROUP_NOT_INFORMED' })
    return right(group)
  }

  static create(input: UserCreateInput): Either<UserGroupError, User> {
    const group = User.requireGroup(input.group)
    if (group.isLeft()) return left(group.value)

    return right(
      new User({
        id: input.id,
        name: input.name,
        email: input.email,
        pendingEmail: null,
        password: input.password,
        status: USER_STATUS.ACTIVE,
        group: group.value,
        groups: [...(input.groups ?? [])],
        notificationsEnabled: true,
        sessionVersion: 0,
        locale: input.locale ?? BASE_LOCALE,
        metadata: input.metadata ?? {},
        trashed: false,
        trashedAt: null,
        createdAt: null,
        updatedAt: null,
      }),
    )
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: UserProps): User {
    return new User({
      ...props,
      groups: [...props.groups],
      metadata: structuredClone(props.metadata),
    })
  }

  /** Only an enabled account opens or renews a session. */
  static ensureEnabled(
    status: UserStatus,
  ): Either<UserSessionError, UserStatus> {
    if (status !== USER_STATUS.ACTIVE) return left({ code: 'USER_INACTIVE' })
    return right(status)
  }

  /** Nobody disables their own account (it would lock them out). */
  static refuseSelfDeactivation(input: {
    readonly target: string
    readonly actor: string
    readonly status?: UserStatus
  }): Either<UserDeactivateSelfError, null> {
    if (input.target === input.actor && input.status === USER_STATUS.INACTIVE)
      return left({ code: 'USER_CANNOT_DEACTIVATE_SELF' })
    return right(null)
  }

  /** The ids of a status batch, without the actor's own account. */
  static othersThan(
    ids: ReadonlyArray<string>,
    actor: string,
  ): ReadonlyArray<string> {
    return ids.filter((id) => id !== actor)
  }

  static refuseSelfTrash(
    targets: ReadonlyArray<string>,
    actor: string,
  ): Either<UserTrashSelfError, null> {
    if (targets.includes(actor)) return left({ code: 'USER_CANNOT_TRASH_SELF' })
    return right(null)
  }

  static refuseSelfDelete(
    targets: ReadonlyArray<string>,
    actor: string,
  ): Either<UserDeleteSelfError, null> {
    if (targets.includes(actor))
      return left({ code: 'USER_CANNOT_DELETE_SELF' })
    return right(null)
  }

  /**
   * Does setting this status end the open sessions? Disabling does: without a
   * new generation the old token was valid again on the reactivation.
   */
  static statusEndsSessions(status: UserStatus): boolean {
    return status === USER_STATUS.INACTIVE
  }

  /** Is the account enabled to open a session right now? */
  openSession(): Either<UserSessionError, User> {
    const enabled = User.ensureEnabled(this.props.status)
    if (enabled.isLeft()) return left(enabled.value)
    return right(this)
  }

  /**
   * Password, e-mail and status belong to the account, which is global. Only
   * what really changes counts: the form sends back the current values.
   */
  touchesCredentials(input: {
    readonly password?: string
    readonly email?: string
    readonly status?: UserStatus
  }): boolean {
    return (
      Boolean(input.password) ||
      this.changesEmail(input.email) ||
      Boolean(input.status && input.status !== this.props.status)
    )
  }

  /** Is `email` given and different from the current one? */
  changesEmail(email: string | undefined): boolean {
    return Boolean(email && email !== this.props.email)
  }

  /**
   * What of an edit the owner must be told: a new password, a new e-mail and
   * a new status. Name and group are silent. Asked before `update`, against
   * the stored values: the form sends back the current ones.
   */
  noticeableChanges(input: {
    readonly password?: string
    readonly email?: string
    readonly status?: UserStatus
  }): UserNoticeableChange[] {
    const changes: UserNoticeableChange[] = []
    if (input.password) changes.push({ kind: 'PASSWORD' })
    if (input.email && this.changesEmail(input.email))
      changes.push({ kind: 'EMAIL', email: input.email })
    if (input.status && input.status !== this.props.status)
      changes.push({ kind: 'STATUS', status: input.status })
    return changes
  }

  /**
   * The account management edit, in one write. A new password and the
   * deactivation end the open sessions, once even when both come together.
   */
  update(input: UserUpdateInput): User {
    const deactivated =
      input.status === USER_STATUS.INACTIVE &&
      this.props.status !== USER_STATUS.INACTIVE

    if (input.name !== undefined) this.props.name = input.name
    if (input.email !== undefined) {
      this.props.email = input.email
      // The administration decided the address: a request of the owner is stale.
      this.props.pendingEmail = null
    }
    if (input.group !== undefined) this.props.group = input.group
    if (input.groups !== undefined) this.props.groups = [...input.groups]
    if (input.status !== undefined) this.props.status = input.status
    if (input.password) this.props.password = input.password

    if (input.password || deactivated) this.endSessions()
    return this
  }

  /**
   * Replaces the metadata values. The caller sends the whole result of the
   * validation (`UserMetadataValidatorService`): groups it did not touch come
   * back as they were stored. Changing metadata does not end sessions.
   */
  changeMetadata(metadata: UserMetadataValues): User {
    this.props.metadata = structuredClone(metadata)
    return this
  }

  /**
   * The owner's edit. A new e-mail ends the tokens that carry the old one in
   * the claim, and a new password ends every session; once when both come.
   */
  editProfile(input: UserProfileInput): User {
    const emailChanged = input.email !== this.props.email

    this.props.name = input.name
    this.props.email = input.email
    if (input.notificationsEnabled !== undefined)
      this.props.notificationsEnabled = input.notificationsEnabled
    // The language does not end the sessions: the controller issues the
    // tokens again with the new claim.
    if (input.locale !== undefined) this.props.locale = input.locale
    if (input.password) this.props.password = input.password

    if (emailChanged || input.password) this.endSessions()
    return this
  }

  /**
   * The owner asks for another e-mail. It only waits: the login stays the
   * current address until the link sent to the new one is used.
   */
  requestEmailChange(email: string): User {
    this.props.pendingEmail = email
    return this
  }

  /**
   * The link of the new mailbox was used: the pending e-mail becomes the
   * login, and every session issued with the old claim ends.
   */
  confirmEmailChange(): Either<UserEmailChangeError, User> {
    const pending = this.props.pendingEmail
    if (!pending) return left({ code: 'USER_EMAIL_CHANGE_NOT_PENDING' })

    this.props.email = pending
    this.props.pendingEmail = null
    this.endSessions()
    return right(this)
  }

  /** A new credential ends the sessions opened with the old one. */
  changePassword(hash: string): User {
    this.props.password = hash
    this.endSessions()
    return this
  }

  /**
   * To the trash. The new generation ends what was already issued: the socket
   * handshake does not look at `trashed`, and the open session kept receiving
   * events.
   */
  trash(at: Date): Either<UserTrashError, User> {
    if (this.props.trashed) return left({ code: 'USER_ALREADY_TRASHED' })

    this.props.trashed = true
    this.props.trashedAt = at
    this.endSessions()
    return right(this)
  }

  restoreFromTrash(): Either<UserRestoreError, User> {
    if (!this.props.trashed) return left({ code: 'USER_NOT_TRASHED' })

    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /** A live account goes away for good only through the trash. */
  ensurePurgeable(): Either<UserRestoreError, User> {
    if (!this.props.trashed) return left({ code: 'USER_NOT_TRASHED' })
    return right(this)
  }

  private endSessions(): void {
    this.props.sessionVersion += 1
  }

  get id(): string {
    return this.props.id
  }

  get name(): string {
    return this.props.name
  }

  get email(): string {
    return this.props.email
  }

  get pendingEmail(): string | null {
    return this.props.pendingEmail
  }

  /** The hash, for the password service to compare; never for a response. */
  get password(): string {
    return this.props.password
  }

  get status(): UserStatus {
    return this.props.status
  }

  get locale(): Locale {
    return this.props.locale
  }

  snapshot(): Readonly<UserProps> {
    return {
      ...this.props,
      groups: [...this.props.groups],
      metadata: structuredClone(this.props.metadata),
    }
  }
}
