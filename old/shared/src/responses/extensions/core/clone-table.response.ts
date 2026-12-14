import { z } from '../../../validator.js'

/** What cloning one or more tables returns: the new ids and the field id maps. */
export const CloneTableCreateResponse = z.object({
  tableId: z.string(),
  slug: z.string(),
  tables: z
    .array(
      z.object({ tableId: z.string(), slug: z.string(), name: z.string() }),
    )
    .optional(),
  fieldIdMap: z.record(z.string(), z.string()),
  fieldIdMaps: z
    .record(z.string(), z.record(z.string(), z.string()))
    .optional(),
})
export type CloneTableCreateResponse = z.infer<typeof CloneTableCreateResponse>
