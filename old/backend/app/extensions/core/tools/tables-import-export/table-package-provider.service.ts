import type { Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Locale } from '#core/i18n'
import type HTTPException from '#exceptions/http.exception'
import TablesImportExportTableExportUseCase from '#extensions/core/tools/tables-import-export/tables/export/export.use-case'
import TablesImportExportTableImportUseCase from '#extensions/core/tools/tables-import-export/tables/import/import.use-case'
import I18nService from '#services/i18n/i18n.service'
import type {
  TablePackage,
  TablePackageExportInput,
  TablePackageImportResult,
} from '#services/table-package/table-package.service'
import type { TablePackageProvider } from '#services/table-package/table-package.service'

/**
 * This tool as a provider of table packages to the core.
 *
 * The environment clone needed to export from one plane and import into another, and for
 * that it injected `ExportTableUseCase` and `ImportTableUseCase` — the concrete
 * classes — inside `services/workspace/`. Here the tool exposes the port
 * the core declares, and registers itself at boot.
 */
@Service()
export default class TablePackageProviderService implements TablePackageProvider {
  /**
   * Constructor injection, and not `getInstanceByToken` inside the method: the
   * container resolves the use-case's **own** dependencies when building it, and resolving
   * by hand returns an instance with the injected fields `undefined`; the
   * import's `schemaBuilder` blew up with `Cannot read properties of undefined`.
   */
  constructor(
    private readonly exportUseCase: TablesImportExportTableExportUseCase,
    private readonly importUseCase: TablesImportExportTableImportUseCase,
    private readonly i18n: I18nService,
  ) {}

  async export(
    input: TablePackageExportInput,
  ): Promise<Either<HTTPException, TablePackage>> {
    const exported = await this.exportUseCase.execute({
      slugs: input.slugs,
      exportType: input.exportType,
      // Whoever exports a whole plane does not leave a table behind, so the
      // orphan relationship check would only get in the way.
      acknowledgeMissingRelationships: true,
      // The plane's slugs, not the actor's choice: a hidden table is a 403.
      planeExport: true,
      actor: input.owner,
    })

    if (exported.isLeft()) return left(exported.value)

    return right(exported.value)
  }

  inspect(pkg: TablePackage, locale: Locale): Promise<HTTPException | null> {
    return Promise.resolve(
      this.importUseCase.inspect(this.i18n.translator(locale), pkg),
    )
  }

  async import(input: {
    pkg: TablePackage
    owner: Actor
  }): Promise<Either<HTTPException, TablePackageImportResult>> {
    const imported = await this.importUseCase.execute({
      fileContent: input.pkg,
      actor: input.owner,
    })

    if (imported.isLeft()) return left(imported.value)

    return right({
      tables: imported.value.tables.length,
      fields: imported.value.importedFields,
      menus: imported.value.importedMenus,
    })
  }
}
