/**
 * The record of an installed extension.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Base, JsonObject, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { RowGuardSettings } from './row.js'
import type { EXTENSION_TYPE } from '../enums/extension.js'

/**
 * Core behavior a plugin can intercept. The single source of the literal
 * the manifest declares in `placement.kind` -- it was loose in the schema and in the
 * use-case that reads it.
 */
export const PLUGIN_KIND = {
  ROW_ACCESS_GUARD: 'row-access-guard',
} as const

/** The modes of the per-table scope. See `ExtensionTableScope`. */
export const EXTENSION_TABLE_SCOPE_MODE = {
  NONE: 'none',
  ALL: 'all',
  SPECIFIC: 'specific',
} as const

export type ExtensionTableScopeMode = ValueOf<typeof EXTENSION_TABLE_SCOPE_MODE>

/**
 * Which tables the plugin applies to.
 *
 * `none` is the factory default, and means **never configured**. Before, that
 * role belonged to `all`, which is also the operator's explicit choice ("applies to
 * every table") -- and the collision turned the guard off: the service saw `all`,
 * saw the guard declare `supportsScopeAll: false`, and skipped. Binding to every
 * table, the option the interface presents as the broadest, was the
 * one that left them all unprotected.
 */
export type ExtensionTableScope = {
  mode: ExtensionTableScopeMode
  tableIds: string[]
}

export type ExtensionRequires = {
  lowcodejs?: string
  extensions?: string[]
}

export type ExtensionPermissions = {
  /**
   * Roles allowed to view/use the extension. Empty (`[]`) or absent
   * = any authenticated user can see it.
   */
  view: string[]
}

export type Extension = Merge<
  Base,
  {
    /** The package the extension belongs to (e.g. "core", "marcos-pdf-tools"). */
    pkg: string
    type: ValueOf<typeof EXTENSION_TYPE>
    /** A unique identifier within (pkg, type). */
    extensionId: string
    name: string
    description: string | null
    version: string
    author: string | null
    icon: string | null
    image: string | null
    /** Placement slots. Only for PLUGIN. Plugins can show up in multiple slots. */
    slots: string[]
    /** The module's default URL. Only for MODULE. */
    route: string | null
    /** URL of the extension's settings screen. When present, shows a "Configurar" button in /extensions. */
    configRoute: string | null
    /** Subgroup in the Tools menu. Only for TOOL. */
    submenu: string | null
    enabled: boolean
    /** False if the manifest no longer exists on disk in the current boot. */
    available: boolean
    /** Per-table scope configuration (relevant for PLUGIN). */
    tableScope: ExtensionTableScope
    /** Per-table settings: a tableId -> extension settings map (Mixed field). */
    tableSettings: Record<string, RowGuardSettings>
    /** The complete manifest, for audit/diagnosis. */
    manifestSnapshot: JsonObject
    requires: ExtensionRequires
    permissions: ExtensionPermissions
  }
>

/**
 * The operator's decision about an extension **in a workspace**.
 *
 * The catalog (`Extension`) belongs to the installation: whoever writes it is the loader, reading the
 * disk. Enabling/disabling, choosing tables and configuring settings are workspace
 * decisions, and `tableScope.tableIds`/`tableSettings` keep ids of `Table`, which
 * only exist inside the workspace where they were created. Keeping that in the catalog
 * made workspace B read the table ids of A.
 *
 * The absence of a document means "the operator of this workspace decided nothing",
 * and the value falls back to the factory default the catalog carries.
 */
export type ExtensionWorkspaceState = Merge<
  Base,
  Merge<
    { extension: string },
    Pick<Extension, 'enabled' | 'tableScope' | 'tableSettings'>
  >
>
