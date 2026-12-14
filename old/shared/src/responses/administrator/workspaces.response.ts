import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** An isolated workspace inside the installation. */
export const AdministratorWorkspaceShowResponse = DocumentResponse.extend({
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  dataDatabase: z.string(),
  storagePrefix: z.string(),
  /** The installation default workspace: login destination, not archivable. */
  isDefault: z.boolean(),
  owner: z.string(),
})
export type AdministratorWorkspaceShowResponse = z.infer<
  typeof AdministratorWorkspaceShowResponse
>
