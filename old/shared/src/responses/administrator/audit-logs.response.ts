import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '../../enums/logger.js'
import type { UserRef } from '../../records/auth.js'
import type { JsonObject, ValueOf } from '../../records/common.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** An audit log entry, with the readable label of the cited object. */
export const AdministratorAuditLogShowResponse = DocumentResponse.extend({
  url: z.string(),
  user: z.custom<UserRef>().nullable(),
  action: z.enum(LOGGER_ACTION_TYPE),
  object: z.enum(LOGGER_OBJECT_TYPE).nullable(),
  object_id: z.string().nullable(),
  /** Readable name/title of the cited object; `null` without a label. */
  objectLabel: z.string().nullable().optional(),
  content: z.custom<JsonObject>().nullable(),
  /** Data of the record referenced by `object_id`; `null` outside a dynamic table row. */
  creator: z.custom<UserRef>().nullable(),
  updater: z.custom<UserRef>().nullable(),
  objectCreatedAt: z.string().nullable(),
  objectUpdatedAt: z.string().nullable(),
})
export type AdministratorAuditLogShowResponse = z.infer<
  typeof AdministratorAuditLogShowResponse
>

/** `GET /logs/stats`: `byAction` brings only the actions that have records. */
export const AdministratorAuditLogStatsResponse = z.object({
  total: z.number(),
  today: z.number(),
  byAction:
    z.custom<Partial<Record<ValueOf<typeof LOGGER_ACTION_TYPE>, number>>>(),
})
export type AdministratorAuditLogStatsResponse = z.infer<
  typeof AdministratorAuditLogStatsResponse
>
