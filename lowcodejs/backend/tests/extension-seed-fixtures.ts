import {
  EXTENSION_TYPE,
  EXTENSION_TABLE_SCOPE_MODE,
  PLUGIN_KIND,
} from '@lowcodejs/shared'
import type { Extension, RowGuardSettings } from '@lowcodejs/shared'
import type { Document, ObjectId } from 'mongodb'

import { TenantScope } from '#core/tenant-scope'
import type { IsolatedWorkspace } from '#tests/auth-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

/**
 * Extension state in the specs. Enabling the package in a plane and binding the row
 * guard to a table were blocks copied across several specs.
 */

/** Only the `sigilosos` group sees `CONFIDENTIAL`, and the specs' actor is not in it. */
export const ROW_GUARD_SETTINGS: RowGuardSettings = {
  visibility: {
    enabled: true,
    fieldSlug: 'visibility',
    values: ['PUBLIC', 'CONFIDENTIAL'],
    groupMatrix: {
      PUBLIC: ['grupo-qualquer'],
      CONFIDENTIAL: ['grupo-sigilosos'],
    },
    defaultValue: 'PUBLIC',
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: false },
  dateWindow: { mode: 'off' },
}

/** The `manifestSnapshot` of a plugin declared as a row guard. */
export const ROW_GUARD_MANIFEST = {
  manifestSnapshot: { placement: { kind: PLUGIN_KIND.ROW_ACCESS_GUARD } },
}

/**
 * The `core:row-access` plugin catalog, created by hand. The `manifestSnapshot`
 * changes between specs (`{}` or the `PLUGIN_KIND.ROW_ACCESS_GUARD` placement):
 * it comes in through `overrides`.
 */
export async function seedRowAccessPlugin(
  overrides: Document = {},
): Promise<Extension> {
  return stores.extensions.create({
    pkg: 'core',
    type: EXTENSION_TYPE.PLUGIN,
    extensionId: 'row-access',
    name: 'Row Access (spec)',
    version: '1.0.0',
    enabled: true,
    available: true,
    tableScope: { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] },
    tableSettings: {},
    manifestSnapshot: {},
    permissions: { view: [] },
    ...overrides,
  })
}

/**
 * Upsert of the extension state in the current plane. `installationScope` runs
 * inside `runInInstallationScope`; without it, in the setup fallback plane.
 */
export async function bindExtensionState(
  extensionId: string | ObjectId,
  state: Document,
  options: { installationScope?: boolean } = {},
): Promise<void> {
  async function upsert(): Promise<void> {
    await stores.extensionWorkspaceStates
      .collection()
      .updateOne({ extension: extensionId }, { $set: state }, { upsert: true })
  }

  if (options.installationScope) {
    await TenantScope.runInInstallationScope(upsert)
    return
  }
  await upsert()
}

/**
 * Enables (or disables) an already cataloged extension. Without `workspace`, in the
 * installation plane — where the request lands without the `x-workspace` header; with it, in the
 * per-workspace state, which is the same document the toggle route writes.
 * `pkg` is optional because half the specs looked only by `extensionId`.
 */
export async function setExtensionEnabled(options: {
  extensionId: string
  pkg?: string
  enabled?: boolean
  workspace?: IsolatedWorkspace['workspace']
  /** The plugin table scope on the plane; absent, what was there stays. */
  tableScope?: { mode: 'none' | 'all' | 'specific'; tableIds: string[] }
}): Promise<void> {
  const extension = await orFail(
    stores.extensions.collection().findOne({
      ...(options.pkg && { pkg: options.pkg }),
      extensionId: options.extensionId,
    }),
  )

  async function upsert(): Promise<void> {
    await stores.extensionWorkspaceStates.collection().updateOne(
      { extension: extension._id },
      {
        $set: {
          enabled: options.enabled ?? true,
          ...(options.tableScope && { tableScope: options.tableScope }),
        },
      },
      { upsert: true },
    )
  }

  const workspace = options.workspace
  if (workspace) await TenantScope.runWithWorkspaceScope(workspace, upsert)
  if (!workspace) await TenantScope.runInInstallationScope(upsert)
}

/**
 * Binds the row guard to this table and **disables** its extension. It is the
 * state in which `composeWriteDecision` denies: there is an ACL configured and it vanished.
 */
export async function bindDisabledRowGuard(tableId: string): Promise<void> {
  const extension = await orFail(
    stores.extensions.collection().findOne({
      pkg: 'core',
      extensionId: 'row-access',
    }),
  )

  await bindExtensionState(
    extension._id,
    {
      enabled: false,
      tableScope: {
        mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
        tableIds: [tableId],
      },
      tableSettings: { [tableId]: {} },
    },
    { installationScope: true },
  )
}
