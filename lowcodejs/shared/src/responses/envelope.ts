import { z } from '../validator.js'

/**
 * The error body every API route returns (`architecture.md` §10). Mirrors the
 * `ErrorResponse` the backend sends through `ResponseEnvelope.sendError`:
 * `code` is what the client compares, `message` is UI text, `errors` is
 * `field -> message`.
 */
export const ErrorEnvelope = z.object({
  message: z.string(),
  status: z.number(),
  code: z.string(),
  errors: z.record(z.string(), z.string()).optional(),
})
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>

/** The `meta` block of a paginated listing (`ResponseEnvelope.buildMeta`). */
export const PaginationMeta = z.object({
  total: z.number(),
  page: z.number(),
  perPage: z.number(),
  lastPage: z.number(),
  firstPage: z.number(),
})
export type PaginationMeta = z.infer<typeof PaginationMeta>

/** A paginated listing: the page of records plus its `meta`. */
export type Paginated<TEntity> = {
  data: Array<TEntity>
  meta: PaginationMeta
}

/**
 * The fields every stored document carries once serialized: the dates travel
 * as ISO text, never as `Date`.
 */
export const DocumentResponse = z.object({
  _id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().nullable(),
  trashedAt: z.string().nullable(),
  trashed: z.boolean(),
})
export type DocumentResponse = z.infer<typeof DocumentResponse>

/** Builders of the envelope schemas around a record schema. */
export class Envelope {
  /** The `Paginated<T>` schema of a record schema. */
  static paginated<TEntity>(entity: z.ZodType<TEntity>) {
    return z.object({ data: z.array(entity), meta: PaginationMeta })
  }
}
