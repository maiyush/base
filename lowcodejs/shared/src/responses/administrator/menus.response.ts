import { AdministratorUserShowResponse } from './users.response.js'
import { MENU_ITEM_TYPE } from '../../enums/menu.js'
import type { PermissionBinding } from '../../records/auth.js'
import type { MenuExtensionRef } from '../../records/menu.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'
import { WorkspaceTableShowResponse } from '../workspace/tables.response.js'

/** A menu item. `table` and `parent` are ids in the listings and objects in `show`. */
export const AdministratorMenuShowResponse = DocumentResponse.extend({
  name: z.string(),
  slug: z.string(),
  type: z.enum(MENU_ITEM_TYPE),
  table: z.union([WorkspaceTableShowResponse, z.string()]).nullable(),
  // The getters resolve the menu -> menu cycle at runtime; the annotations are
  // what TypeScript needs to infer it (zod.dev/api#recursive-objects).
  get parent(): z.ZodNullable<
    z.ZodUnion<readonly [typeof AdministratorMenuShowResponse, z.ZodString]>
  > {
    return z.union([AdministratorMenuShowResponse, z.string()]).nullable()
  },
  url: z.string().nullable(),
  html: z.string().nullable(),
  icon: z.string().nullable(),
  owner: AdministratorUserShowResponse.nullable(),
  order: z.number(),
  isInitial: z.boolean(),
  extension: z.custom<MenuExtensionRef>().nullable(),
  /** Option visibility (Group|Public|Nobody); `null` in legacy menus. */
  visibility: z.custom<PermissionBinding>().nullable().optional(),
  get children(): z.ZodOptional<
    z.ZodArray<typeof AdministratorMenuShowResponse>
  > {
    return z.array(AdministratorMenuShowResponse).optional()
  },
})
export type AdministratorMenuShowResponse = z.infer<
  typeof AdministratorMenuShowResponse
>
