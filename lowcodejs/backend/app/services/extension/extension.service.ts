import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, sep } from 'node:path'

import { EXTENSION_TYPE, Json } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ModuleScan } from '#core/module-scan'
import { ExtensionRepository } from '#repositories/extension/extension.repository'

import type {
  ExtensionBoot,
  ExtensionReference,
  LoadExtensionsResult,
} from './extension.contract'
import { ExtensionContract, ManifestSchema } from './extension.contract'

type ExtensionType = ValueOf<typeof EXTENSION_TYPE>

/**
 * TOTAL map over `EXTENSION_TYPE`: the folder the loader scans for each
 * type. It was a list of pairs -- a new type went into the enum and was never
 * scanned from disk, without anything breaking.
 */
const FOLDER_BY_TYPE = {
  [EXTENSION_TYPE.PLUGIN]: 'plugins',
  [EXTENSION_TYPE.MODULE]: 'modules',
  [EXTENSION_TYPE.TOOL]: 'tools',
} as const satisfies Record<ExtensionType, string>

/**
 * An entry inside an extension folder (`<pkg>/<pasta do tipo>/<id>/...`):
 * what proves the `<id>` folder is a directory, and not a loose file in the type
 * folder.
 */
const EXTENSION_ENTRY = new RegExp(
  `^[^/\\\\]+[/\\\\](?:${Object.values(FOLDER_BY_TYPE).join('|')})[/\\\\][^/\\\\]+[/\\\\]`,
)

@Service()
export default class ExtensionService implements ExtensionContract {
  constructor(private readonly extensions: ExtensionRepository) {}

  private resolveExtensionsRoot(): string {
    return join(process.cwd(), 'app/extensions')
  }

  /** Extracts the placement slots, returning [] for plugins with kind. */
  private resolvePlacementSlots(
    placement: { slots: string[] } | { kind: string } | undefined,
  ): string[] {
    if (!placement) return []
    if ('slots' in placement) return placement.slots
    return []
  }

  /**
   * `boot.ts` in dev and under `@swc-node/register`; `boot.js` after `tsup`. The
   * `loadControllers` resolves the same duality the same way.
   */
  private resolveBootFile(directory: string): string | null {
    for (const filename of ['boot.ts', 'boot.js']) {
      const candidate = join(directory, filename)
      if (existsSync(candidate)) return candidate
    }

    return null
  }

  /**
   * Each extension folder on disk: `app/extensions/<pkg>/<pasta do tipo>/<id>`,
   * in package, type (that of `EXTENSION_TYPE`) and id order. The scan is that of
   * `listModuleFiles`, the same as the bootstrap; the folder comes in through what is inside
   * it, and an empty folder has no manifest or boot to read. The caller
   * checks the root first.
   */
  private async *extensionDirs(root: string): AsyncGenerator<{
    pkg: string
    type: ExtensionType
    extensionId: string
    dir: string
  }> {
    const inside = new Set<string>()
    for (const file of await ModuleScan.listModuleFiles(
      root,
      EXTENSION_ENTRY,
    )) {
      const [pkg, folder, extensionId] = file.split(sep)
      inside.add([pkg, folder, extensionId].join(sep))
    }
    const packages = [
      ...new Set([...inside].map((path) => path.split(sep)[0] ?? '')),
    ]

    for (const pkg of packages.sort()) {
      for (const type of Object.values(EXTENSION_TYPE)) {
        const prefix = join(pkg, FOLDER_BY_TYPE[type]) + sep
        const ids = [...inside]
          .filter((path) => path.startsWith(prefix))
          .map((path) => path.slice(prefix.length))
          .sort()

        for (const extensionId of ids) {
          yield {
            pkg,
            type,
            extensionId,
            dir: join(root, pkg, FOLDER_BY_TYPE[type], extensionId),
          }
        }
      }
    }
  }

  /** The `default` of an extension `boot.ts` (the function `typeof`). */
  private isExtensionBoot(value: unknown): value is ExtensionBoot {
    return typeof value === 'function'
  }

  async boot(): Promise<number> {
    const root = this.resolveExtensionsRoot()
    if (!existsSync(root)) return 0

    let booted = 0

    for await (const { pkg, extensionId, dir } of this.extensionDirs(root)) {
      const bootFile = this.resolveBootFile(dir)
      if (!bootFile) continue

      try {
        const { default: boot } = await ModuleScan.importModule(bootFile)
        if (!this.isExtensionBoot(boot)) continue

        await boot({ pluginKey: `${pkg}:${extensionId}` })
        booted += 1
      } catch (error) {
        // An extension that fails at boot does not bring down the process: the others and the
        // core go on, and its registration is already in the database.
        logger.error(
          { err: error },
          `[Extensions] boot de ${pkg}/${extensionId} falhou:`,
        )
      }
    }

    logger.info(`[Extensions] ${booted} boot(s) executado(s).`)

    return booted
  }

  async load(): Promise<LoadExtensionsResult> {
    const root = this.resolveExtensionsRoot()

    if (!existsSync(root)) {
      logger.info('[Extensions] Diretório extensions/ não encontrado, pulando.')
      return { loaded: 0, invalid: 0, unavailable: 0 }
    }

    const presentKeys: ExtensionReference[] = []
    let invalid = 0

    for await (const { pkg, type, extensionId, dir } of this.extensionDirs(
      root,
    )) {
      const manifestPath = join(dir, 'manifest.json')
      if (!existsSync(manifestPath)) continue

      try {
        // The file belongs to whoever wrote the extension: it comes in untyped, and only a
        // JSON object goes on to the schema.
        const raw = Json.objectFrom(
          JSON.parse(await readFile(manifestPath, 'utf-8')),
        )
        if (!raw) throw new Error('manifest.json nao e um objeto JSON')
        const manifest = ManifestSchema.parse({ ...raw, type })

        if (manifest.id !== extensionId) {
          logger.error(
            `[Extensions] Manifest id "${manifest.id}" não bate com a pasta "${extensionId}" em ${manifestPath}`,
          )
          invalid += 1
          continue
        }

        // Registers without stepping on what is the operator's decision: on an already
        // existing record it only updates the manifest and returns `available: true`; the
        // `core` package is born enabled (`Extension.register`).
        await this.extensions.register({
          pkg,
          type,
          extensionId,
          name: manifest.name,
          description: manifest.description ?? null,
          version: manifest.version,
          author: manifest.author ?? null,
          icon: manifest.icon ?? null,
          image: manifest.image ?? null,
          slots: this.resolvePlacementSlots(manifest.placement),
          route: manifest.route ?? null,
          configRoute: manifest.configRoute ?? null,
          submenu: manifest.tool?.submenu ?? null,
          manifestSnapshot: raw,
          requires: manifest.requires ?? {},
          permissions: { view: manifest.permissions?.view ?? [] },
        })

        presentKeys.push({ pkg, type, extensionId })
      } catch (error) {
        invalid += 1
        logger.error(
          { err: error },
          `[Extensions] Manifest inválido em ${manifestPath}:`,
        )
      }
    }

    // An extension that disappeared from disk becomes unavailable, but is not deleted: the
    // record keeps `enabled`/`tableScope`, which come back if the package
    // reappears.
    const unavailable = await this.extensions.markUnavailableExcept(presentKeys)

    logger.info(
      `[Extensions] ${presentKeys.length} carregada(s), ${invalid} inválida(s), ${unavailable} marcada(s) indisponível.`,
    )

    return {
      loaded: presentKeys.length,
      invalid,
      unavailable,
    }
  }
}
