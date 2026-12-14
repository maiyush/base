import type { Either, Actor } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale } from '#core/i18n'
import type HTTPException from '#exceptions/http.exception'

/**
 * The tables package — template or template+records — as a **core** format.
 *
 * Before, the type was `ExportResult`, imported from inside
 * `app/extensions/core/tools/tables-import-export/`: the core contract declaring
 * the data shape with the type of an extension. Here the direction inverts — the core
 * declares the format and the port, and the tool that knows how to produce it registers itself.
 *
 * An open shape on purpose: what checks version, schema and compatibility is the
 * tool itself, on import. Closing the shape here would force the core to
 * follow each new field of its format.
 */
export type TablePackage = Record<string, unknown>

/**
 * The tool refusal, as its use-case answered it (incompatible
 * version, unknown format, conflicting slug). Whoever consumes the port
 * carries it as an opaque value and returns it in the response without rebuilding status
 * nor `code`: the tool is the one that knows what it refused.
 */
export type TablePackageRefusal = HTTPException

export type TablePackageExportInput = {
  slugs: string[]
  /** `structure` carries only the template; `full` also carries the records. */
  exportType: 'structure' | 'full'
  /** Who exports: the `actor` of the request that asked. */
  owner: Actor
}

export type TablePackageImportResult = {
  tables: number
  fields: number
  menus: number
}

/**
 * Who knows how to pack and unpack tables. Implemented by the
 * `tables-import-export` tool, which registers itself at boot.
 *
 * Absent means the tool was removed from the installation: cloning an environment
 * copies nothing, instead of breaking the boot.
 */
export type TablePackageProvider = {
  export(
    input: TablePackageExportInput,
  ): Promise<Either<TablePackageRefusal, TablePackage>>

  import(input: {
    pkg: TablePackage
    owner: Actor
  }): Promise<Either<TablePackageRefusal, TablePackageImportResult>>

  /**
   * The package shape, without writing: what `import` would refuse on an **empty**
   * target (the environment the environment import is going to create), before
   * starting.
   */
  inspect(
    pkg: TablePackage,
    locale: Locale,
  ): Promise<TablePackageRefusal | null>
}

/**
 * Registry of who knows how to pack tables. Same design as the row-access guards
 * registry: the extension announces itself at boot, and the core only knows the port.
 */
@Service()
export default class TablePackageService {
  private current: TablePackageProvider | null = null

  /** Called in the tool `boot.ts`. The last one to register wins. */
  register(provider: TablePackageProvider): void {
    this.current = provider
  }

  /** `null` when no import/export tool is installed. */
  provider(): TablePackageProvider | null {
    return this.current
  }
}
