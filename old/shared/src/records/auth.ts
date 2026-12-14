/**
 * Account, group, area permission and session token — who the user is and what they can do.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { UserMetadataValues } from './user-metadata-group.js'
import type {
  TOKEN_STATUS,
  USER_STATUS,
  PERMISSION_TARGET,
  JWT_TYPE,
  Role,
} from '../enums/auth.js'
import { ROLE } from '../enums/auth.js'
import type { MessageLocale } from '../validator.js'

/**
 * What the token is for.
 *
 * Without this, `magic-link` and `validate-code` read the **same** pool: the
 * six-digit code that password recovery sends by e-mail served, on its own,
 * for `GET /authentication/magic-link?code=...` to issue a full session. A public
 * route, GET, six digits, no rate limit.
 */
export const TOKEN_PURPOSE = {
  PASSWORD_RECOVERY: 'PASSWORD_RECOVERY',
  MAGIC_LINK: 'MAGIC_LINK',
  // The link sent to the new mailbox of an e-mail change (`backend.md` §5.7 item 7).
  EMAIL_CHANGE: 'EMAIL_CHANGE',
} as const
// The role's pt-BR label, the same as the frontend's `USER_GROUP_MAPPER`. The system
// group is written with an English name ("Manager"); whoever shows it to a person
// (the users CSV, the exported USER_GROUP field value) reads it from here through the
// slug's role (`UserRoles.ofSlug`). Total over the enum: a new role without a label
// breaks the build.
export const ROLE_LABEL = {
  [ROLE.MASTER]: 'Master (Super Administrador)',
  [ROLE.ADMINISTRATOR]: 'Administrador',
  [ROLE.MANAGER]: 'Gerente',
  [ROLE.REGISTERED]: 'Registrado',
} as const satisfies Record<Role, string>

// There is one system group per role, and the group slug IS the role: whoever
// materializes them (`WorkspaceService.ensureSystemGroups`) walks the same enum.
// Deriving instead of spelling out means a new role comes in here on its own.
export const SYSTEM_GROUP_SLUGS: ReadonlySet<string> = new Set<string>(
  Object.values(ROLE),
)

/**
 * What the session is for.
 *
 * `FULL` is the application usage session: whoever came in through the password, the magic
 * link or the renewal. `PASSWORD_RECOVERY` is the session born from the
 * validation of the six-digit code, and it buys **one** thing: finishing the
 * password change.
 *
 * Without this separation, getting the code sent by e-mail right gave a full session —
 * reading and writing everything the account reaches, for 24 hours, without ever proving
 * to know the password. The code proves access to the inbox, and that is why
 * it authorizes *changing* the credential; it is not the credential.
 *
 * Absent from tokens issued before this field: it counts as `FULL`, so as not to
 * drop an open session at deploy time.
 */
export const SESSION_SCOPE = {
  FULL: 'FULL',
  PASSWORD_RECOVERY: 'PASSWORD_RECOVERY',
} as const

export type JWTPayload = {
  sub: string
  email: string
  role: ValueOf<typeof ROLE>
  type: ValueOf<typeof JWT_TYPE>
  /**
   * Session generation. The middleware compares it with `user.sessionVersion`: changing
   * the password or deactivating/removing the user increments the counter and drops the
   * tokens already issued. Absent from tokens before this field, it counts as 0.
   */
  sessionVersion?: number
  /**
   * What this session can do. See `SESSION_SCOPE`. Absent from tokens
   * before this field, it counts as `FULL`.
   */
  scope?: ValueOf<typeof SESSION_SCOPE>
  /**
   * Token identifier. In the refresh it is what allows detecting reuse: the
   * rotation marks the `jti` as spent, and presenting it again reveals that the
   * cookie leaked. In the access it is the sign-out revocation key. Absent from
   * tokens before this field — on those none of this can be seen.
   */
  jti?: string
  /** Expiry in seconds (standard JWT claim), stamped by `jwtSign`. */
  exp?: number
  /**
   * The account language (`users.locale`), only in the access: it prevails over
   * `Accept-Language` in the session. Absent from tokens before this field.
   */
  locale?: MessageLocale
}

export type ValidationToken = Merge<
  Base,
  {
    user: User
    code: string
    status: ValueOf<typeof TOKEN_STATUS>
    purpose: ValueOf<typeof TOKEN_PURPOSE>
  }
>

export type Permission = Merge<
  Base,
  {
    name: string
    slug: string
    description: string | null
  }
>

export type Group = Merge<
  Base,
  {
    name: string
    slug: string
    description: string | null
    permissions: Permission[]
    // Ids of the encompassed groups (multi-link). Whoever belongs to this group inherits
    // the access granted to them (transitive closure). E.g. Manager encompasses
    // Registered. Kept as ids (not populated): a reference, not an aggregate.
    encompasses: string[]
    /**
     * System group: the default capabilities the system already granted
     * once. `ensureSystemGroups` only adds those that are not here -- without
     * that, a capability the admin revoked came back on the next seed. Hidden.
     */
    grantedByDefault?: string[]
  }
>

export type User = Merge<
  Base,
  {
    name: string
    email: string
    password: string
    status: ValueOf<typeof USER_STATUS>
    // Main group: defines the `role` in the JWT and the compatibility with the legacy
    // RBAC. Still required.
    group: Group
    // Additional groups: the user also belongs to these. The effective access is
    // the closure of `{group} ∪ groups` following `encompasses`.
    groups: Group[]
    notificationsEnabled: boolean
    /** The e-mail asked for and not yet confirmed; never in a response (`hidden`). */
    pendingEmail?: string | null
    /** Ver `JWTPayload.sessionVersion`. */
    sessionVersion: number
    /**
     * The account language: it goes in the token claims and prevails over
     * `Accept-Language` in the session; e-mail and jobs use this one (`i18n.md` §3).
     */
    locale: MessageLocale
    /**
     * Values of the metadata groups (`user-metadata-groups`), by group slug and
     * field slug. An old account, without the key, reads `{}`.
     */
    metadata: UserMetadataValues
  }
>

// A lean user ref populated in the response (creator/updater and USER field).
export type UserRef = Pick<User, '_id' | 'name' | 'email'>

// A lean group ref populated in the response (USER_GROUP field).
export type GroupRef = Pick<Group, '_id' | 'name' | 'slug'>

// Binding of an action to whoever can perform it. `group` is only used when
// kind === GROUP (the group id).
export type PermissionBinding = {
  kind: ValueOf<typeof PERMISSION_TARGET>
  group: string | null
}

// ── Error log ("Historico de erros") ──────────────────────────────────

/** The (populated) user associated with the error, in the screen's "Usuario" column. */
export type ErrorLogUser = UserRef

/** The system role (`ROLE`) of a user or of a group. */
export class UserRoles {
  /**
   * The user's role, derived from the primary group.
   *
   * `toUpperCase` because the group slug is lower case in the database and `ROLE` is
   * upper case; fallback to `REGISTERED` because an account without a primary group exists
   * -- a member that only has `WorkspaceMember.groups` -- and denying by absence would give
   * 401 where the right decision is "the lowest role".
   *
   * It has more than one consumer: token issuing and the paths that call
   * `authorize` outside a route with `TableAccessMiddleware`. The second was
   * written with a raw `group?.slug` and was fail-closed for whoever has no primary
   * group.
   */
  static resolve(
    user: { group?: { slug?: string } | null } | null | undefined,
  ): Role {
    return UserRoles.ofSlug(user?.group?.slug) ?? ROLE.REGISTERED
  }

  /**
   * The system role of a group slug, or `null` for a custom group. The
   * slug is written lower case and `ROLE` is upper case: comparing raw never matched.
   */
  static ofSlug(slug: string | null | undefined): Role | null {
    const upper = slug?.toUpperCase()
    return Object.values(ROLE).find((item) => item === upper) ?? null
  }
}

/**
 * Why access to a table was denied. A fact, and not an HTTP response: the
 * `PermissionService` decides, and whoever asks (middleware, use-case) translates
 * through `accessDenialException` (`#exceptions/handler`).
 */
export const ACCESS_DENIAL = {
  /** No session: 401 `AUTHENTICATION_REQUIRED`. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** A session without a loaded account: 403 `FORBIDDEN`. */
  NO_USER: 'NO_USER',
  /** An account outside the active status: 403 `USER_NOT_ACTIVE`. */
  USER_NOT_ACTIVE: 'USER_NOT_ACTIVE',
  /** Neither profile, nor binding, nor capability allow: 403. */
  INSUFFICIENT_PERMISSIONS: 'INSUFFICIENT_PERMISSIONS',
  /** A table action without a table: 400 `TABLE_REQUIRED`. */
  TABLE_REQUIRED: 'TABLE_REQUIRED',
  /**
   * Table the actor reaches by no action (not owner, not member, no binding):
   * 404 `TABLE_NOT_FOUND`, the same answer as a slug that does not exist.
   */
  TABLE_HIDDEN: 'TABLE_HIDDEN',
} as const

export type AccessDenial = ValueOf<typeof ACCESS_DENIAL>

/**
 * The denials of whoever asks for a table by `_id`
 * (`PermissionService.accessToTableId`): those of `ACCESS_DENIAL` plus the
 * table that does not exist in the current scope (404 `TABLE_NOT_FOUND`). Separate
 * so whoever only gets the `authorize` decision does not have to handle a case that
 * never arrives.
 */
export const TABLE_ID_DENIAL = {
  ...ACCESS_DENIAL,
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
} as const

export type TableIdDenial = ValueOf<typeof TABLE_ID_DENIAL>
