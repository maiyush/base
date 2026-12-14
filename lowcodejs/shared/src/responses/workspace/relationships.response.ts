import type { JsonObject } from '../../records/common.js'
import { z } from '../../validator.js'

/** A link between two records (pivot), as the `/links` endpoints return it. */
export const WorkspaceRelationshipLinkResponse = z.object({
  _id: z.string(),
  relationshipId: z.string(),
  sourceId: z.string(),
  targetId: z.string(),
  order: z.number(),
  metadata: z.custom<JsonObject>().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type WorkspaceRelationshipLinkResponse = z.infer<
  typeof WorkspaceRelationshipLinkResponse
>
