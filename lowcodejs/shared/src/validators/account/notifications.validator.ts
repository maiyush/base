import { identifier, ValidatorRules, z } from '../../validator.js'

/** The schema pieces of account/notifications: Zod factories its validators share. */
export class AccountNotificationsSchemas {
  /**
   * Input of the `notifications` slice. Single source: the generator derives from here the
   * route JSON Schema, reading the controller `validate()`.
   */
  static readonly notificationPaginatedQuery = () => {
    return {
      page: ValidatorRules.page(),
      perPage: ValidatorRules.perPage().default(20),
      unreadOnly: ValidatorRules.boolFlag(),
    }
  }
}

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AccountNotificationDeleteValidator = z.object(identifier())

export const AccountNotificationMarkAsReadValidator = z.object(identifier())

export const AccountNotificationPaginateValidator = z.object(
  AccountNotificationsSchemas.notificationPaginatedQuery(),
)
