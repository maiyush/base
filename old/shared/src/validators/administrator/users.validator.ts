import { USER_STATUS } from '../../enums/auth.js'
import type { Merge } from '../../merge.js'
import { ValidatorRules } from '../../validator.js'
import {
  email,
  identifier,
  objectId,
  partialFields,
  requiredText,
  strongPassword,
  userMetadataValues,
  z,
} from '../../validator.js'

/**
 * The `users` input contract the form and the API share: the same
 * schema on both sides (_standards/architecture.md §10). Listing, export,
 * trash and bulk operations only the API validates: they
 * follow below, in this same file.
 */

export function userStatus() {
  return z.enum(USER_STATUS)
}

/** The user fields; creation and edit derive from here. */
function userFields() {
  return {
    name: requiredText(),
    email: email(),
    group: objectId(),
    groups: z.array(objectId()),
    password: strongPassword(),
  }
}

/** On creation, all required except the extra groups. */
export function userCreateBody() {
  const { groups, ...required } = userFields()
  return {
    ...required,
    groups: groups.optional(),
    metadata: userMetadataValues(),
  }
}

/** On edit, all optional and none `null`; the status only exists here. */
export function userUpdateBody() {
  return {
    ...partialFields({ ...userFields(), status: userStatus() }),
    // Only the groups the body mentions change; the rest stays as stored.
    metadata: userMetadataValues(),
  }
}

export const AdministratorUserCreateValidator = z.object(userCreateBody())

export const AdministratorUserUpdateValidator = z.object({
  params: z.object(identifier()),
  body: z.object(userUpdateBody()),
})

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const USER_SORT_COLUMNS = [
  'name',
  'email',
  'group',
  'status',
  'created-at',
] as const

/**
 * Entry of the `users` slice: the validators and the types derived from them.
 *
 * This is the single source: the generator derives the JSON Schema from here by reading the
 * controller's `validate()`, so the rule does not exist written twice.
 * Create and edit are the same schema in the form: the schemas above.
 */

// ── Blocos reusados ───────────────────────────────────────────────────

/** The schema pieces of administrator/users: Zod factories its validators share. */
export class AdministratorUsersSchemas {
  /** Search, filters and sorting common to list and export. */
  static readonly userFilterFields = () => {
    return {
      search: ValidatorRules.search(),

      trashed: ValidatorRules.boolFlag(),

      status: userStatus().optional(),

      ...ValidatorRules.sortFields(USER_SORT_COLUMNS),
    }
  }

  // ── Read ───────────────────────────────────────────────────────────
  static readonly userPaginatedQuery = () => {
    return {
      ...AdministratorUsersSchemas.userFilterFields(),
      ...ValidatorRules.paginationFields(),
    }
  }

  /** `ids` of the three bulk operations without another field. */
  static readonly userBulkIdsBody = () => {
    return { ids: ValidatorRules.bulkIds() }
  }

  static readonly userBulkUpdateBody = () => {
    return {
      ids: ValidatorRules.bulkIds(),
      status: userStatus(),
    }
  }

  /**
   * Search of the user picker (forum, mention, USER field). A short page on
   * purpose: it is for choosing someone, not for sweeping the environment.
   */
  static readonly userLookupQuery = () => {
    return {
      search: ValidatorRules.search(),
      page: ValidatorRules.page(),
      perPage: z.coerce.number().int().min(1).max(20).default(20),
    }
  }
}

// ── Update ────────────────────────────────────────────────────────────

export type AdministratorUserUpdatePayload = Merge<
  z.infer<typeof AdministratorUserLookupShowValidator>,
  z.infer<typeof AdministratorUserUpdateValidator>['body']
>

export type AdministratorUserPaginatePayload = z.infer<
  typeof AdministratorUserPaginateValidator
>

export type AdministratorUserExportCsvPayload = z.infer<
  typeof AdministratorUserExportCsvValidator
>

export type AdministratorUserShowPayload = z.infer<
  typeof AdministratorUserLookupShowValidator
>

// ── Lookup (user picker) ───────────────────────────────────────

export type AdministratorUserLookupPayload = z.infer<
  typeof AdministratorUserLookupValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorUserBulkDeleteValidator = z.object(
  AdministratorUsersSchemas.userBulkIdsBody(),
)

export const AdministratorUserBulkUnarchiveValidator = z.object(
  AdministratorUsersSchemas.userBulkIdsBody(),
)

export const AdministratorUserBulkArchiveValidator = z.object(
  AdministratorUsersSchemas.userBulkIdsBody(),
)

export const AdministratorUserBulkUpdateValidator = z.object(
  AdministratorUsersSchemas.userBulkUpdateBody(),
)

export const AdministratorUserDeleteValidator = z.object(identifier())

export const AdministratorUserExportCsvValidator = z.object(
  AdministratorUsersSchemas.userFilterFields(),
)

export const AdministratorUserLookupShowValidator = z.object(identifier())

export const AdministratorUserLookupValidator = z.object(
  AdministratorUsersSchemas.userLookupQuery(),
)

export const AdministratorUserPaginateValidator = z.object(
  AdministratorUsersSchemas.userPaginatedQuery(),
)

export const AdministratorUserUnarchiveValidator = z.object(identifier())

export const AdministratorUserArchiveValidator = z.object(identifier())

export const AdministratorUserShowValidator = z.object(identifier())

export type AdministratorUserCreatePayload = z.input<
  typeof AdministratorUserCreateValidator
>

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorUserPaginateQuery = Partial<
  z.infer<typeof AdministratorUserPaginateValidator>
>
