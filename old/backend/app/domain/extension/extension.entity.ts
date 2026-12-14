import {
  EXTENSION_TYPE,
  EXTENSION_TABLE_SCOPE_MODE,
  Json,
  PLUGIN_KIND,
} from '@lowcodejs/shared'
import type {
  Base,
  Extension as ExtensionRecord,
  ExtensionTableScope,
  Merge,
  RowGuardSettings,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  ExtensionBulkSettingsError,
  ExtensionTableScopeError,
} from './extension.errors'

export type ExtensionType = ValueOf<typeof EXTENSION_TYPE>

/**
 * What the `manifest.json` on disk registers in the catalog: everything but
 * the operator fields (`enabled`, `tableScope`, `tableSettings`), which are a
 * factory default written once, and `available`, which the loader decides.
 */
export type ExtensionManifest = Readonly<
  Omit<
    ExtensionRecord,
    keyof Base | 'enabled' | 'available' | 'tableScope' | 'tableSettings'
  >
>

export type ExtensionProps = Merge<
  Omit<ExtensionRecord, '_id' | 'pkg' | 'type' | 'extensionId' | 'createdAt'>,
  {
    readonly id: string
    readonly pkg: string
    readonly type: ExtensionType
    readonly extensionId: string
    readonly createdAt: Date | null
  }
>

/** The package shipped with the platform: born enabled. */
const SHIPPED_PACKAGE = 'core'

/**
 * An extension of the installation's catalog: what the loader found on disk
 * (`manifest.json`) plus the factory default of the operator fields. The
 * catalog is the installation's; what each workspace decides lives in the
 * `ExtensionWorkspaceState`, which starts from this factory default.
 */
export class Extension {
  private constructor(private readonly props: ExtensionProps) {}

  /** The scope of a plugin that was never bound: no table at all. */
  static emptyTableScope(): ExtensionTableScope {
    return { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] }
  }

  /**
   * First registration of a manifest found on disk. The `core` package ships
   * with the platform and is born enabled; every other one is born disabled
   * and unbound.
   */
  static register(
    input: Merge<ExtensionManifest, { readonly id: string }>,
  ): Extension {
    return new Extension({
      ...Extension.manifestOf(input),
      id: input.id,
      pkg: input.pkg,
      type: input.type,
      extensionId: input.extensionId,
      enabled: input.pkg === SHIPPED_PACKAGE,
      available: true,
      tableScope: Extension.emptyTableScope(),
      tableSettings: {},
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: ExtensionProps): Extension {
    return new Extension({ ...props })
  }

  /** The fields a manifest carries besides the key (`pkg`/`type`/`id`). */
  private static manifestOf(
    manifest: ExtensionManifest,
  ): Omit<ExtensionManifest, 'pkg' | 'type' | 'extensionId'> {
    return {
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      author: manifest.author,
      icon: manifest.icon,
      image: manifest.image,
      slots: manifest.slots,
      route: manifest.route,
      configRoute: manifest.configRoute,
      submenu: manifest.submenu,
      manifestSnapshot: manifest.manifestSnapshot,
      requires: manifest.requires,
      permissions: manifest.permissions,
    }
  }

  /**
   * The manifest is on disk again (or still): its metadata replaces the
   * stored one and the extension is available. What the operator decided
   * (`enabled`, `tableScope`, `tableSettings`) stays as it was.
   */
  refreshManifest(manifest: ExtensionManifest): void {
    Object.assign(this.props, Extension.manifestOf(manifest))
    this.props.available = true
  }

  /** Scope and settings per table apply to plugins only. */
  ensureTableScoped(): Either<ExtensionTableScopeError, Extension> {
    if (!this.isPlugin) return left({ code: 'EXTENSION_NOT_A_PLUGIN' })
    return right(this)
  }

  /**
   * Settings in bulk need a plugin whose manifest declares itself a row
   * access guard (`placement.kind`): the settings schema is the guard's.
   */
  ensureBulkConfigurable(): Either<ExtensionBulkSettingsError, Extension> {
    if (!this.isPlugin) return left({ code: 'EXTENSION_NOT_A_PLUGIN' })
    if (!this.declaresRowGuard())
      return left({ code: 'EXTENSION_NOT_A_ROW_GUARD' })
    return right(this)
  }

  private declaresRowGuard(): boolean {
    const placement = Json.objectFrom(this.props.manifestSnapshot.placement)
    return placement?.kind === PLUGIN_KIND.ROW_ACCESS_GUARD
  }

  get id(): string {
    return this.props.id
  }

  /** Only a plugin binds tables (scope and settings per table). */
  get isPlugin(): boolean {
    return this.props.type === EXTENSION_TYPE.PLUGIN
  }

  get available(): boolean {
    return this.props.available
  }

  /** `<pkg>:<extensionId>`: the key the plugin registers its guard under. */
  get pluginKey(): string {
    return this.props.pkg.concat(':').concat(this.props.extensionId)
  }

  /** The operator fields as the catalog carries them: the factory default. */
  get factoryDefault(): {
    readonly enabled: boolean
    readonly tableScope: ExtensionTableScope
    readonly tableSettings: Record<string, RowGuardSettings>
  } {
    return {
      enabled: this.props.enabled,
      tableScope: this.props.tableScope,
      tableSettings: this.props.tableSettings,
    }
  }

  snapshot(): Readonly<ExtensionProps> {
    return { ...this.props }
  }
}
