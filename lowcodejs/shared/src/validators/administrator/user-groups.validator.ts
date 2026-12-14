import type { Merge } from '../../merge.js'
import { ValidatorRules } from '../../validator.js'
import {
  blankToNull,
  identifier,
  objectId,
  partialFields,
  requiredText,
  z,
} from '../../validator.js'

/**
 * The `user-groups` input contract the form and the API share: the
 * same schema on both sides (_standards/architecture.md §10). Listing,
 * export, trash and bulk operations only the API validates: they
 * follow below, in this same file.
 *
 * The description has a ceiling of 255: the screen accepted 2048 and the API refused the rest.
 */

function userGroupDescription() {
  return blankToNull(z.string().trim().max(255).nullable())
}

/**
 * The group fields, as creation requires them; the edit derives them from here. The
 * description stays out: it accepts `null` (clearing) on both.
 */
function userGroupFields() {
  return {
    name: requiredText(),
    permissions: z.array(objectId()).min(1),
    encompasses: z.array(objectId()),
  }
}

export function userGroupCreateBody() {
  const { encompasses, ...required } = userGroupFields()
  return {
    ...required,
    description: userGroupDescription(),
    encompasses: encompasses.optional(),
  }
}

export function userGroupUpdateBody() {
  return {
    ...partialFields(userGroupFields()),
    description: userGroupDescription().optional(),
  }
}

export const AdministratorUserGroupCreateValidator = z.object(
  userGroupCreateBody(),
)
export type AdministratorUserGroupCreatePayload = z.infer<
  typeof AdministratorUserGroupCreateValidator
>

export const AdministratorUserGroupUpdateValidator = z.object({
  params: z.object(identifier()),
  body: z.object(userGroupUpdateBody()),
})

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const USER_GROUP_SORT_COLUMNS = [
  'name',
  'description',
  'created-at',
] as const

/**
 * Entry of the `user-groups` slice. Single source: the generator derives from here the route's JSON
 * Schema, reading the controller's `validate()`. Create and edit are the
 * same schema in the form: the schemas above.
 */

/** The schema pieces of administrator/user-groups: Zod factories its validators share. */
export class AdministratorUserGroupsSchemas {
  /** Search and sorting common to list and export. */
  static readonly userGroupFilterFields = () => {
    return {
      search: ValidatorRules.search(),
      trashed: ValidatorRules.boolFlag(),
      ...ValidatorRules.sortFields(USER_GROUP_SORT_COLUMNS),
    }
  }

  // ── Read ───────────────────────────────────────────────────────────
  static readonly userGroupPaginatedQuery = () => {
    return {
      ...AdministratorUserGroupsSchemas.userGroupFilterFields(),
      ...ValidatorRules.paginationFields(),
    }
  }

  /** `ids` of the three bulk operations. */
  static readonly userGroupBulkIdsBody = () => {
    return {
      ids: ValidatorRules.bulkIds(),
    }
  }
}

// ── Update ────────────────────────────────────────────────────────────

export type AdministratorUserGroupUpdatePayload = Merge<
  z.infer<typeof AdministratorUserGroupShowValidator>,
  z.infer<typeof AdministratorUserGroupUpdateValidator>['body']
>

export type AdministratorUserGroupShowPayload = z.infer<
  typeof AdministratorUserGroupShowValidator
>

// ── Trash and deletion ────────────────────────────────────────────────

export type AdministratorUserGroupArchivePayload = z.infer<
  typeof AdministratorUserGroupShowValidator
>

export type AdministratorUserGroupUnarchivePayload = z.infer<
  typeof AdministratorUserGroupShowValidator
>

export type AdministratorUserGroupDeletePayload = z.infer<
  typeof AdministratorUserGroupShowValidator
>

// ── Bulk operations ────────────────────────────────────────────────

export type AdministratorUserGroupBulkArchivePayload = z.infer<
  typeof AdministratorUserGroupBulkDeleteValidator
>
export type AdministratorUserGroupBulkUnarchivePayload = z.infer<
  typeof AdministratorUserGroupBulkDeleteValidator
>
export type AdministratorUserGroupBulkDeletePayload = z.infer<
  typeof AdministratorUserGroupBulkDeleteValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorUserGroupBulkDeleteValidator = z.object(
  AdministratorUserGroupsSchemas.userGroupBulkIdsBody(),
)

export const AdministratorUserGroupBulkUnarchiveValidator = z.object(
  AdministratorUserGroupsSchemas.userGroupBulkIdsBody(),
)

export const AdministratorUserGroupBulkArchiveValidator = z.object(
  AdministratorUserGroupsSchemas.userGroupBulkIdsBody(),
)

export const AdministratorUserGroupDeleteValidator = z.object(identifier())

export const AdministratorUserGroupExportCsvValidator = z.object(
  AdministratorUserGroupsSchemas.userGroupFilterFields(),
)

export const AdministratorUserGroupPaginateValidator = z.object(
  AdministratorUserGroupsSchemas.userGroupPaginatedQuery(),
)

export const AdministratorUserGroupUnarchiveValidator = z.object(identifier())

export const AdministratorUserGroupArchiveValidator = z.object(identifier())

export const AdministratorUserGroupShowValidator = z.object(identifier())

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorUserGroupPaginateQuery = Partial<
  z.infer<typeof AdministratorUserGroupPaginateValidator>
>
