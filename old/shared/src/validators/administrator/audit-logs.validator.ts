import { identifier, ValidatorRules, z } from '../../validator.js'

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const AUDIT_SORT_COLUMNS = [
  'created-at',
  'user',
  'action',
  'object',
  'object-id',
  'url',
] as const

export type AdministratorAuditLogShowPayload = z.infer<
  typeof AdministratorAuditLogShowValidator
>

/** The schema pieces of administrator/audit-logs: Zod factories its validators share. */
export class AdministratorAuditLogsSchemas {
  /**
   * The filters of the History screen. The listing and the totals (`/logs/stats`)
   * declare them the same way, so the cards count what the table lists.
   */
  private static readonly loggerFilterFields = () => {
    return {
      search: ValidatorRules.search(),

      // Filters logs by trash state (default: active).
      trashed: ValidatorRules.boolFlag(),

      // CSV of LOGGER_ACTION_TYPE / LOGGER_OBJECT_TYPE (e.g. "CREATE,UPDATE").
      actions: z.string().trim().max(255).optional(),
      objects: z.string().trim().max(255).optional(),

      // CSV of user ids (who did the action).
      user: z.string().trim().max(2600).optional(),

      // Date range (ISO) applied over createdAt.
      ...ValidatorRules.dateRangeFields(),
    }
  }

  static readonly loggerPaginatedQuery = () => {
    return {
      ...ValidatorRules.paginationFields(),

      ...AdministratorAuditLogsSchemas.loggerFilterFields(),

      // Sorting by column (mirrors the screen's DataTableColumnHeader).
      ...ValidatorRules.sortFields(AUDIT_SORT_COLUMNS),
    }
  }

  /**
   * `/logs/stats`: the same filters as the listing, without page nor order. The
   * `timeZone` (IANA) decides where "today" starts; missing or unknown, the
   * instance's `APP_TIMEZONE` holds.
   */
  static readonly loggerStatsQuery = () => {
    return {
      ...AdministratorAuditLogsSchemas.loggerFilterFields(),

      timeZone: ValidatorRules.timeZone(),
    }
  }
}

export type AdministratorAuditLogPaginatePayload = z.infer<
  typeof AdministratorAuditLogPaginateValidator
>

export type AdministratorAuditLogStatsPayload = z.infer<
  typeof AdministratorAuditLogStatsValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorAuditLogPaginateValidator = z.object(
  AdministratorAuditLogsSchemas.loggerPaginatedQuery(),
)

export const AdministratorAuditLogShowValidator = z.object(identifier())

export const AdministratorAuditLogStatsValidator = z.object(
  AdministratorAuditLogsSchemas.loggerStatsQuery(),
)

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorAuditLogPaginateQuery = Partial<
  z.infer<typeof AdministratorAuditLogPaginateValidator>
>

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorAuditLogStatsQuery = Partial<
  z.infer<typeof AdministratorAuditLogStatsValidator>
>
