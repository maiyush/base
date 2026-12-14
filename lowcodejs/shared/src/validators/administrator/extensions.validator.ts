import type { Merge } from '../../merge.js'
import { EXTENSION_TABLE_SCOPE_MODE } from '../../records/extension.js'
import type { RowGuardSettings } from '../../records/row.js'
import {
  OBJECT_ID_REGEX,
  identifier,
  objectId,
  objectOf,
  z,
} from '../../validator.js'

/** The schema pieces of administrator/extensions: Zod factories its validators share. */
export class AdministratorExtensionsSchemas {
  /**
   * Input of the `extensions` slice. Single source: the generator derives from here the JSON
   * Schema of the route, reading the controller `validate()`.
   */
  static readonly extensionToggleBody = () => {
    return {
      enabled: z.boolean(),
    }
  }

  /**
   * `specific` with an empty list is accepted: it is the "0 tables" the screen shows
   * after unchecking everything, and the use-case stores it as `none`.
   */
  static readonly extensionConfigureTableScopeBody = () => {
    return {
      mode: z.enum(EXTENSION_TABLE_SCOPE_MODE),
      tableIds: z.array(objectId()).default([]),
    }
  }

  static readonly bulkConfigureTableSettingsBody = () => {
    return {
      /**
       * Map of tableId -> settings to persist in bulk.
       * The settings are validated individually by the guard before persisting.
       */
      tableSettings: z
        .record(z.string(), objectOf<RowGuardSettings>())
        .refine(
          (settings) => Object.keys(settings).length <= BULK_TABLE_SETTINGS_MAX,
          { params: { rule: 'maxLength', max: BULK_TABLE_SETTINGS_MAX } },
        )
        // The key becomes a `Table` id in the plugin state and in `tableScope`:
        // any string got in there, and one that is not an ObjectId brought down the
        // table read with 500 in the middle of the batch.
        .refine(
          (settings) =>
            Object.keys(settings).every((key) => OBJECT_ID_REGEX.test(key)),
          { params: { rule: 'record.keys.objectId' } },
        ),
    }
  }
}

/** Cap of tables configured in a single call. */
const BULK_TABLE_SETTINGS_MAX = 500

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorExtensionBulkConfigureTableSettingsValidator =
  z.object({
    params: z.object(identifier()),
    body: z.object(
      AdministratorExtensionsSchemas.bulkConfigureTableSettingsBody(),
    ),
  })

export const AdministratorExtensionConfigureTableScopeValidator = z.object({
  params: z.object(identifier()),
  body: z.object(
    AdministratorExtensionsSchemas.extensionConfigureTableScopeBody(),
  ),
})

export const AdministratorExtensionToggleValidator = z.object({
  params: z.object(identifier()),
  body: z.object(AdministratorExtensionsSchemas.extensionToggleBody()),
})

// ── What the client sends (`architecture.md` §10) ──────────────────────

export type AdministratorExtensionTogglePayload = Merge<
  z.infer<typeof AdministratorExtensionToggleValidator>['params'],
  z.infer<typeof AdministratorExtensionToggleValidator>['body']
>

export type AdministratorExtensionConfigureTableScopePayload = Merge<
  z.infer<typeof AdministratorExtensionConfigureTableScopeValidator>['params'],
  z.infer<typeof AdministratorExtensionConfigureTableScopeValidator>['body']
>
