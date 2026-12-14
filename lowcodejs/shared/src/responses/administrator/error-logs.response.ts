import type { UserRef } from '../../records/auth.js'
import { z } from '../../validator.js'

/** A recorded API error. */
export const AdministratorErrorLogShowResponse = z.object({
  _id: z.string(),
  statusCode: z.number(),
  message: z.string(),
  cause: z.string().nullable(),
  method: z.string(),
  url: z.string(),
  /** The populated ref, or the id when the referenced account no longer exists. */
  user: z.union([z.custom<UserRef>(), z.string()]).nullable(),
  /** Field -> message map of the API error envelope; the shape varies per endpoint. */
  errors: z.unknown(),
  resolved: z.boolean(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type AdministratorErrorLogShowResponse = z.infer<
  typeof AdministratorErrorLogShowResponse
>

/** `GET /error-logs/stats`: `server` is 5xx; `client`, 4xx. */
export const AdministratorErrorLogStatsResponse = z.object({
  total: z.number(),
  today: z.number(),
  server: z.number(),
  client: z.number(),
})
export type AdministratorErrorLogStatsResponse = z.infer<
  typeof AdministratorErrorLogStatsResponse
>
