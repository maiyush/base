import { left, right, TABLE_TYPE } from '@lowcodejs/shared'
import type { Either, Actor, JsonObject } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale } from '#core/i18n'
import type { WorkspaceScopeInput } from '#core/tenant-scope'
import { TenantScope } from '#core/tenant-scope'
import { TableRepository } from '#repositories/table/table.repository'
import TablePackageService from '#services/table-package/table-package.service'
import type { TablePackageRefusal } from '#services/table-package/table-package.service'
import type { TablePackage } from '#services/table-package/table-package.service'

/** Data plan. `null` = the installation. */
export type WorkspacePlane = WorkspaceScopeInput | null

/**
 * What travels in the package. `structure` is the template (tables, fields, relationships,
 * menus); `full` also carries the records.
 *
 * Files travel in neither: the package is JSON, and the binary of a FILE
 * field lives in the storage of the source environment.
 */
export type WorkspaceExportType = 'structure' | 'full'

/**
 * The package of a workspace is the tables package: the clone reuses the
 * import/export tool. The format belongs to **the core** (`core/table-package.contract.ts`) —
 * it was `ExportResult`, a type from inside `app/extensions/`, and that is why the
 * core contract depended on an extension.
 */
export type WorkspacePackage = TablePackage

/**
 * The package as it ARRIVES at the import: either what the export just produced (internal
 * clone), or raw JSON coming from the route. What checks version and format is
 * `import-table`, and until then one cannot claim the second case is valid.
 */
export type WorkspacePackageInput = WorkspacePackage | JsonObject

export type WorkspaceCloneInput = {
  /** Source plan. `null` = the installation. */
  readonly source: WorkspacePlane
  /** The environment that was just born and will receive the copy. */
  readonly target: WorkspaceScopeInput
  /** Owner of the tables created at the target. */
  readonly owner: Actor
}

/**
 * The package tool refused the package (`backend.md` §5.3: the service
 * returns a fact, the use-case translates). `refusal` is its answer, which the
 * use-case returns as it came.
 */
export type WorkspaceCloneError = {
  readonly code: 'WORKSPACE_PACKAGE_REFUSED'
  readonly refusal: TablePackageRefusal
}

export type WorkspaceCloneResult = {
  readonly tables: number
  readonly fields: number
  readonly menus: number
}

const EMPTY: WorkspaceCloneResult = { tables: 0, fields: 0, menus: 0 }

/**
 * Content transfer between plans.
 *
 * It does not reimplement the copy: it reuses `tables-import-export`, which already solves the
 * hard part: remapping ids of table, field, `RelationshipDefinition` and
 * menu item, and disambiguating conflicting slugs. What this service adds is
 * the **plan**: exports running inside the source, imports running inside the
 * target. Both sides use the same models; what decides what each one
 * sees is the scope.
 *
 * Both halves are public because three paths combine them in different
 * ways: clone (both in memory), export to file (only the first) and
 * import from file (only the second).
 */
@Service()
export default class WorkspaceCloneService {
  /**
   * The packer comes from the registry, not from an import of the two use-cases of the
   * tool: the core stops naming the extension, and it announces itself at boot.
   * Without an installed tool there is nothing to export, and cloning copies nothing.
   */
  constructor(
    private readonly tables: TableRepository,
    private readonly packages: TablePackageService,
  ) {}

  private inPlane<T>(
    plane: WorkspacePlane,
    callback: () => Promise<T>,
  ): Promise<T> {
    if (!plane) return TenantScope.runInInstallationScope(callback)

    return TenantScope.runWithWorkspaceScope(plane, callback)
  }

  /**
   * Packs the content of a plan. `null` when the plan has no
   * top-level table; there is no empty package, there is an absence of a package. The
   * package tool refusal comes back as `Left` (`WORKSPACE_PACKAGE_REFUSED`).
   */
  async exportPlane(input: {
    plane: WorkspacePlane
    owner: Actor
    exportType: WorkspaceExportType
  }): Promise<Either<WorkspaceCloneError, WorkspacePackage | null>> {
    return this.inPlane(input.plane, async () => {
      // Only top-level tables: `FIELD_GROUP` is a subtable and travels inside the owner
      // table, in the export package itself.
      const tables = await this.tables.listOfType(TABLE_TYPE.TABLE, false)

      const slugs = tables.map((table) => table.slug)

      if (slugs.length === 0) return right(null)

      const provider = this.packages.provider()
      if (!provider) return right(null)

      const exported = await provider.export({
        slugs,
        exportType: input.exportType,
        owner: input.owner,
      })
      if (exported.isLeft()) return left(this.refused(exported.value))
      return right(exported.value)
    })
  }

  /** Is the package valid? Without writing anything — to check before provisioning. */
  async inspectPackage(
    pkg: WorkspacePackageInput,
    locale: Locale,
  ): Promise<WorkspaceCloneError | null> {
    const provider = this.packages.provider()
    if (!provider) return null
    const refusal = await provider.inspect(pkg, locale)
    if (!refusal) return null
    return this.refused(refusal)
  }

  /** The package tool refusal, as a clone fact. */
  private refused(refusal: TablePackageRefusal): WorkspaceCloneError {
    return { code: 'WORKSPACE_PACKAGE_REFUSED', refusal }
  }

  /** Applies a package inside a plan; the import refusal comes back as `Left`. */
  async importIntoPlane(input: {
    plane: WorkspaceScopeInput
    pkg: WorkspacePackageInput
    owner: Actor
  }): Promise<Either<WorkspaceCloneError, WorkspaceCloneResult>> {
    return this.inPlane(input.plane, async () => {
      const provider = this.packages.provider()
      if (!provider) {
        throw new Error(
          '[workspace-clone] ferramenta de import/export de tabelas ausente',
        )
      }

      const imported = await provider.import({
        pkg: input.pkg,
        owner: input.owner,
      })
      if (imported.isLeft()) return left(this.refused(imported.value))
      return right(imported.value)
    })
  }

  /**
   * Copies the **structure** of a plan to a new environment. Records do not go
   * along; what is cloned here is the template, not the content.
   */
  async cloneStructure(
    input: WorkspaceCloneInput,
  ): Promise<Either<WorkspaceCloneError, WorkspaceCloneResult>> {
    // `structure`: a template is a mold, not content. Records do not go along, and that is
    // why files do not either; there is no FILE field value pointing to
    // any storage.
    const exported = await this.exportPlane({
      plane: input.source,
      owner: input.owner,
      exportType: 'structure',
    })

    if (exported.isLeft()) return left(exported.value)
    if (!exported.value) return right(EMPTY)

    return this.importIntoPlane({
      plane: input.target,
      pkg: exported.value,
      owner: input.owner,
    })
  }
}
