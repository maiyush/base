import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

import { Json, TEMPLATE_DEFAULT_ID } from '@lowcodejs/shared'
import type { TemplateManifest } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TemplateTheme } from '#core/template-theme'
import { Env } from '#start/env'

import type {
  LoadTemplatesResult,
  TemplateAsset,
  TemplateEntry,
} from './template.contract'
import { TemplateContract, TemplateManifestSchema } from './template.contract'

/** The MIME type of each servable extension; the rest is not served. */
const MIME_BY_EXTENSION = new Map<string, string>([
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
])

@Service()
export default class TemplateService implements TemplateContract {
  private catalog = new Map<string, TemplateEntry>()
  private loading: Promise<LoadTemplatesResult> | null = null

  /**
   * `TEMPLATES_DIR`, or the `templates/` folder at the repository root: with
   * the process in `backend/` (dev and suite) it is one level up; in the image,
   * it is `/app/templates`, beside the process.
   */
  private resolveRoot(): string {
    if (Env.TEMPLATES_DIR) return Env.TEMPLATES_DIR

    const beside = join(process.cwd(), 'templates')
    if (existsSync(beside)) return beside

    return join(process.cwd(), '..', 'templates')
  }

  private async read(root: string, id: string): Promise<TemplateEntry> {
    const directory = join(root, id)

    // The file belongs to whoever wrote the template: it comes in untyped, and
    // only a JSON object goes on to the schema.
    const raw = Json.objectFrom(
      JSON.parse(await readFile(join(directory, 'template.json'), 'utf-8')),
    )
    if (!raw) throw new Error('template.json is not a JSON object')

    const input = TemplateManifestSchema.parse(raw)
    if (input.id !== id) {
      throw new Error(`id "${input.id}" does not match the folder "${id}"`)
    }

    const manifest: TemplateManifest = {
      id: input.id,
      name: input.name,
      version: input.version,
      author: input.author,
      description: input.description ?? null,
      preview: input.preview ?? null,
      fonts: input.fonts ?? [],
      supports: input.supports,
      customizable: input.customizable,
    }

    const css = await readFile(join(directory, 'theme.css'), 'utf-8')
    const fontFiles = new Set(manifest.fonts.map((font) => font.file))
    const theme = TemplateTheme.theme(id, css, fontFiles)
    if (theme.isLeft()) {
      throw new Error(`${theme.value.code}: ${theme.value.detail}`)
    }

    return { manifest, stylesheet: theme.value, directory }
  }

  async load(root: string = this.resolveRoot()): Promise<LoadTemplatesResult> {
    const catalog = new Map<string, TemplateEntry>()
    let invalid = 0

    if (!existsSync(root)) {
      logger.error(`[Templates] Folder ${root} not found.`)
      this.catalog = catalog
      return { loaded: 0, invalid: 0 }
    }

    const folders = await readdir(root, { withFileTypes: true })
    for (const folder of folders.filter((each) => each.isDirectory())) {
      try {
        catalog.set(folder.name, await this.read(root, folder.name))
      } catch (error) {
        invalid += 1
        logger.error(
          { err: error },
          `[Templates] Invalid template at ${join(root, folder.name)}:`,
        )
      }
    }

    if (!catalog.has(TEMPLATE_DEFAULT_ID)) {
      logger.error(
        `[Templates] The "${TEMPLATE_DEFAULT_ID}" template is required.`,
      )
    }

    this.catalog = catalog
    logger.info(`[Templates] ${catalog.size} loaded, ${invalid} invalid.`)

    return { loaded: catalog.size, invalid }
  }

  /** The catalog, loaded on the first read when the boot has not run yet. */
  private async ready(): Promise<void> {
    if (this.catalog.size > 0) return
    this.loading ??= this.load().finally(() => {
      this.loading = null
    })
    await this.loading
  }

  async list(): Promise<ReadonlyArray<TemplateEntry>> {
    await this.ready()
    return [...this.catalog.values()].sort((a, b) =>
      a.manifest.id.localeCompare(b.manifest.id),
    )
  }

  async find(id: string): Promise<TemplateEntry | null> {
    await this.ready()
    return this.catalog.get(id) ?? null
  }

  async resolve(id: string): Promise<TemplateEntry | null> {
    const found = await this.find(id)
    if (found) return found
    return this.find(TEMPLATE_DEFAULT_ID)
  }

  async asset(id: string, file: string): Promise<TemplateAsset | null> {
    const entry = await this.find(id)
    if (!entry) return null

    const declared = new Set<string>(
      entry.manifest.fonts.map((font) => font.file),
    )
    if (entry.manifest.preview) declared.add(entry.manifest.preview)
    if (!declared.has(file)) return null

    const mime = MIME_BY_EXTENSION.get(extname(file).toLowerCase())
    if (!mime) return null

    let path = join(entry.directory, 'fonts', file)
    if (file === entry.manifest.preview) path = join(entry.directory, file)
    if (!existsSync(path)) return null

    return { path, mime }
  }
}
