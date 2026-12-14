import { EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import type { ExtensionTableScope, RowGuardSettings } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { Extension } from '#domain/extension/extension.entity'

import type {
  ExtensionScopeError,
  ExtensionSwitchError,
} from './extension-workspace-state.errors'

export type ExtensionWorkspaceStateProps = {
  /** The catalog extension (`Extension.id`) this decision is about. */
  readonly extension: string
  enabled: boolean
  tableScope: ExtensionTableScope
  tableSettings: Record<string, RowGuardSettings>
}

/**
 * Where a plane comes from: a stored decision or the catalog's factory
 * default. Missing scope and settings fall to empty.
 */
export type ExtensionPlaneSource = {
  readonly enabled: boolean
  readonly tableScope?: ExtensionTableScope | null
  readonly tableSettings?: Record<string, RowGuardSettings> | null
}

/**
 * What one workspace decided about an extension of the catalog: on or off,
 * which tables it binds and the settings per table. Its own entity, not part
 * of the `Extension`: the catalog is the installation's and has one writer
 * (the loader), while this record is scoped to the workspace, because the ids
 * it keeps are of `Table`, which only exists inside the workspace. Without a
 * stored decision, the state starts from the catalog's factory default
 * (`ExtensionWorkspaceState.of`).
 */
export class ExtensionWorkspaceState {
  private constructor(private readonly props: ExtensionWorkspaceStateProps) {}

  /** The state from a stored decision or the factory default of the catalog. */
  static of(
    extension: string,
    source: ExtensionPlaneSource,
  ): ExtensionWorkspaceState {
    return new ExtensionWorkspaceState({
      extension,
      enabled: source.enabled,
      tableScope: source.tableScope ?? Extension.emptyTableScope(),
      tableSettings: source.tableSettings ?? {},
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: ExtensionWorkspaceStateProps): ExtensionWorkspaceState {
    return new ExtensionWorkspaceState({ ...props })
  }

  /**
   * On or off in this workspace. Turning on needs the code on disk
   * (`available`). Turning off a plugin bound to tables would drop the row
   * guard of those tables silently: the operator unbinds the scope first
   * (`mode: 'none'`), an action that says what it does.
   */
  switchTo(
    enabled: boolean,
    context: { readonly available: boolean; readonly plugin: boolean },
  ): Either<ExtensionSwitchError, ExtensionWorkspaceState> {
    if (enabled && !context.available)
      return left({ code: 'EXTENSION_UNAVAILABLE' })
    if (!enabled && context.plugin && this.hasTableBinding())
      return left({ code: 'EXTENSION_HAS_TABLE_BINDING' })

    this.props.enabled = enabled
    return right(this)
  }

  /**
   * The tables the plugin applies to. No table chosen is the same as
   * unbinding (`none`). A guard that cannot enforce "every table" denies every
   * row in that mode, so `all` is refused for it rather than emptying the
   * workspace silently.
   */
  scopeTo(
    scope: ExtensionTableScope,
    context: { readonly supportsScopeAll: boolean },
  ): Either<ExtensionScopeError, ExtensionWorkspaceState> {
    let next = scope
    if (
      scope.mode === EXTENSION_TABLE_SCOPE_MODE.SPECIFIC &&
      scope.tableIds.length === 0
    )
      next = Extension.emptyTableScope()

    if (
      next.mode === EXTENSION_TABLE_SCOPE_MODE.ALL &&
      !context.supportsScopeAll
    )
      return left({ code: 'TABLE_SCOPE_ALL_NOT_SUPPORTED' })

    this.applyScope(next)
    return right(this)
  }

  /**
   * Binds these tables on top of the ones already bound (`specific`): with
   * the factory `all` the guard would skip the plugin or reach tables nobody
   * configured.
   */
  bindTables(tableIds: ReadonlyArray<string>): void {
    this.applyScope({
      mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC,
      tableIds: Array.from(
        new Set([...this.props.tableScope.tableIds, ...tableIds]),
      ),
    })
  }

  /** The settings of one table; the other tables keep theirs. */
  configureTable(tableId: string, settings: RowGuardSettings): void {
    this.props.tableSettings = {
      ...this.props.tableSettings,
      [tableId]: settings,
    }
  }

  /** The table is gone: out of the scope and of the settings. */
  forgetTable(tableId: string): void {
    this.props.tableScope = {
      ...this.props.tableScope,
      tableIds: this.props.tableScope.tableIds.filter((id) => id !== tableId),
    }
    const tableSettings: Record<string, RowGuardSettings> = {}
    for (const [id, settings] of Object.entries(this.props.tableSettings)) {
      if (id !== tableId) tableSettings[id] = settings
    }
    this.props.tableSettings = tableSettings
  }

  /**
   * The settings follow the scope: `none` drops them, `specific` keeps only
   * the tables still in it, `all` keeps them all. Otherwise settings left
   * behind count as a live binding and the plugin could never be turned off.
   */
  private applyScope(scope: ExtensionTableScope): void {
    this.props.tableScope = scope
    if (scope.mode === EXTENSION_TABLE_SCOPE_MODE.NONE)
      this.props.tableSettings = {}
    if (scope.mode === EXTENSION_TABLE_SCOPE_MODE.SPECIFIC) {
      const inScope = new Set(scope.tableIds.map(String))
      const kept: Record<string, RowGuardSettings> = {}
      for (const [tableId, settings] of Object.entries(
        this.props.tableSettings,
      )) {
        if (inScope.has(tableId)) kept[tableId] = settings
      }
      this.props.tableSettings = kept
    }
  }

  /**
   * The plugin enforces some table here. `none` is the only scope without a
   * binding; stored settings count even under a narrowed scope, because they
   * are still configuration someone made.
   */
  private hasTableBinding(): boolean {
    if (Object.keys(this.props.tableSettings).length > 0) return true
    if (this.props.tableScope.mode === EXTENSION_TABLE_SCOPE_MODE.ALL)
      return true
    return this.props.tableScope.tableIds.length > 0
  }

  get extension(): string {
    return this.props.extension
  }

  get tableScope(): ExtensionTableScope {
    return this.props.tableScope
  }

  snapshot(): Readonly<ExtensionWorkspaceStateProps> {
    return { ...this.props }
  }
}
