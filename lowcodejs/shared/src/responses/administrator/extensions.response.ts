import { EXTENSION_TYPE } from '../../enums/extension.js'
import type { JsonObject } from '../../records/common.js'
import type {
  ExtensionPermissions,
  ExtensionRequires,
  ExtensionTableScope,
} from '../../records/extension.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** An installed extension and its state on the current plane. */
export const AdministratorExtensionShowResponse = DocumentResponse.extend({
  pkg: z.string(),
  type: z.enum(EXTENSION_TYPE),
  extensionId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  version: z.string(),
  author: z.string().nullable(),
  icon: z.string().nullable(),
  image: z.string().nullable(),
  slots: z.array(z.string()),
  route: z.string().nullable(),
  configRoute: z.string().nullable(),
  submenu: z.string().nullable(),
  enabled: z.boolean(),
  available: z.boolean(),
  tableScope: z.custom<ExtensionTableScope>(),
  manifestSnapshot: z.custom<JsonObject>(),
  requires: z.custom<ExtensionRequires>(),
  permissions: z.custom<ExtensionPermissions>(),
  supportsScopeAll: z.boolean(),
  tableSettings: z.record(z.string(), z.custom<JsonObject>()).optional(),
})
export type AdministratorExtensionShowResponse = z.infer<
  typeof AdministratorExtensionShowResponse
>

/** What the bulk table settings route returns. */
export const AdministratorExtensionBulkConfigureTableSettingsResponse =
  z.object({
    applied: z.number(),
    skipped: z.number(),
    errors: z.array(z.string()),
  })
export type AdministratorExtensionBulkConfigureTableSettingsResponse = z.infer<
  typeof AdministratorExtensionBulkConfigureTableSettingsResponse
>
