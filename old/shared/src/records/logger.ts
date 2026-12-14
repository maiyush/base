/**
 * Audit and error log.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { ErrorLogUser, User } from './auth.js'
import type { Base, JsonObject, ValueOf } from './common.js'
import type {
  AUDIT_TOGGLEABLE_ACTIONS,
  LOGGER_OBJECT_TYPE,
} from '../enums/logger.js'
import { LOGGER_ACTION_TYPE } from '../enums/logger.js'
import type { Merge } from '../merge.js'

export type AuditToggleableAction = (typeof AUDIT_TOGGLEABLE_ACTIONS)[number]

/**
 * An action written by the hook that has no key of its own in `/settings`: it turns on
 * and off along with the action it is a variant of. Archiving is a DELETE that does not
 * delete, so whoever turned off deletion in the history does not see the archiving —
 * and the `AUDIT_LOG_ACTIONS` already written in the Settings keeps applying without a
 * migration.
 */
export const AUDIT_ACTION_TOGGLED_BY: Readonly<
  Partial<Record<ValueOf<typeof LOGGER_ACTION_TYPE>, AuditToggleableAction>>
> = {
  [LOGGER_ACTION_TYPE.ARCHIVE]: LOGGER_ACTION_TYPE.DELETE,
  [LOGGER_ACTION_TYPE.TRASH]: LOGGER_ACTION_TYPE.DELETE,
  [LOGGER_ACTION_TYPE.RESTORE]: LOGGER_ACTION_TYPE.UPDATE,
}

/** Historical behavior: the three write ones are recorded, view is not. */
export const AUDIT_LOG_ACTIONS_DEFAULT: Array<AuditToggleableAction> = [
  LOGGER_ACTION_TYPE.CREATE,
  LOGGER_ACTION_TYPE.UPDATE,
  LOGGER_ACTION_TYPE.DELETE,
]

export type Logger = Merge<
  Base,
  {
    url: string
    user: User | null
    action: ValueOf<typeof LOGGER_ACTION_TYPE>
    object: ValueOf<typeof LOGGER_OBJECT_TYPE> | null
    object_id: string | null
    content: JsonObject | null
    // Data of the record referenced by object_id (not of the log). Null when the
    // referenced object is not a dynamic table ROW.
    creator: User | null
    updater: User | null
    objectCreatedAt: Date | null
    objectUpdatedAt: Date | null
  }
>

/**
 * The log as the history listing and detail deliver it: with the readable
 * label of the cited object (table name, record title, menu/user/group
 * name). `null` when the type has no label or the object no longer
 * exists.
 */
export type LoggerListed = Merge<Logger, { objectLabel: string | null }>

export type ErrorLog = {
  _id: string
  statusCode: number
  message: string
  cause: string | null
  method: string
  url: string
  user: ErrorLogUser | null
  errors: unknown
  resolved: boolean
  resolvedAt: Date | null
  createdAt: Date
  updatedAt: Date
}
