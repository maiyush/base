import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** A stored file as the API returns it (upload, FILE field, logo). */
export const WorkspaceFileShowResponse = DocumentResponse.extend({
  url: z.string(),
  filename: z.string(),
  mimetype: z.string(),
  size: z.number(),
  originalName: z.string(),
})
export type WorkspaceFileShowResponse = z.infer<
  typeof WorkspaceFileShowResponse
>
