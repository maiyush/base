import { objectId, ValidatorRules, z } from '../../validator.js'

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const ERROR_LOG_SORT_COLUMNS = [
  'created-at',
  'status',
  'method',
  'url',
] as const

/** Entry of the `error-logs` slice. Single source of the routes' JSON Schema. */

/** The schema pieces of administrator/error-logs: Zod factories its validators share. */
export class AdministratorErrorLogsSchemas {
  /**
   * The filters of the Error history screen. The listing and the totals
   * (`/error-logs/stats`) declare them the same way, so the cards count what the
   * table lists.
   */
  private static readonly errorLogFilterFields = () => {
    return {
      search: ValidatorRules.search(),
      // CSV of HTTP statuses (e.g.: "404,500"); filters by several at once.
      statuses: z.string().trim().max(255).optional(),
      // Date range (ISO) applied over createdAt.
      ...ValidatorRules.dateRangeFields(),
      // List view: 'true' = resolved; 'false' = open; missing = all.
      resolved: ValidatorRules.boolFlag(),
    }
  }

  static readonly errorLogPaginatedQuery = () => {
    return {
      ...ValidatorRules.paginationFields(),
      ...AdministratorErrorLogsSchemas.errorLogFilterFields(),
      // Sorting by column (mirrors the screen's DataTableColumnHeader).
      ...ValidatorRules.sortFields(ERROR_LOG_SORT_COLUMNS),
    }
  }

  /**
   * `/error-logs/stats`: the same filters as the listing, without page nor order. The
   * `timeZone` (IANA) decides where "today" starts; missing or unknown, the
   * instance's `APP_TIMEZONE` holds.
   */
  static readonly errorLogStatsQuery = () => {
    return {
      ...AdministratorErrorLogsSchemas.errorLogFilterFields(),

      timeZone: ValidatorRules.timeZone(),
    }
  }

  /**
   * The `:id` of the per-record routes (`show` and `resolve`).
   *
   * The `id` key, and not the `_id` of the root's `identifier()`: `resolve` already exposed
   * `/:id/resolve`, and two parameter names in the same position of the prefix
   * confuse the route tree.
   */
  static readonly errorLogIdentifierParams = () => {
    return {
      id: objectId(),
    }
  }

  static readonly errorLogResolveBody = () => {
    return {
      resolved: z.boolean(),
    }
  }
}

export type AdministratorErrorLogPaginatePayload = z.infer<
  typeof AdministratorErrorLogPaginateValidator
>

export type AdministratorErrorLogStatsPayload = z.infer<
  typeof AdministratorErrorLogStatsValidator
>

export type ErrorLogIdentifierParams = z.infer<
  typeof AdministratorErrorLogShowValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorErrorLogPaginateValidator = z.object(
  AdministratorErrorLogsSchemas.errorLogPaginatedQuery(),
)

export const AdministratorErrorLogResolveValidator = z.object({
  params: z.object(AdministratorErrorLogsSchemas.errorLogIdentifierParams()),
  body: z.object(AdministratorErrorLogsSchemas.errorLogResolveBody()),
})

export const AdministratorErrorLogShowValidator = z.object(
  AdministratorErrorLogsSchemas.errorLogIdentifierParams(),
)

export const AdministratorErrorLogStatsValidator = z.object(
  AdministratorErrorLogsSchemas.errorLogStatsQuery(),
)

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorErrorLogPaginateQuery = Partial<
  z.infer<typeof AdministratorErrorLogPaginateValidator>
>

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorErrorLogStatsQuery = Partial<
  z.infer<typeof AdministratorErrorLogStatsValidator>
>
