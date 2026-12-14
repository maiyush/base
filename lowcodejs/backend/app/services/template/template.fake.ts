import { TEMPLATE_DEFAULT_ID } from '@lowcodejs/shared'

import type {
  LoadTemplatesResult,
  TemplateAsset,
  TemplateEntry,
} from './template.contract'
import { TemplateContract } from './template.contract'

/**
 * The catalog "on disk" for the unit specs: it answers from the given entries,
 * with no folder to read (`domain.md` §10).
 */
export class TemplateFake extends TemplateContract {
  constructor(private readonly entries: ReadonlyArray<TemplateEntry>) {
    super()
  }

  load(): Promise<LoadTemplatesResult> {
    return Promise.resolve({ loaded: this.entries.length, invalid: 0 })
  }

  list(): Promise<ReadonlyArray<TemplateEntry>> {
    return Promise.resolve(this.entries)
  }

  find(id: string): Promise<TemplateEntry | null> {
    return Promise.resolve(
      this.entries.find((entry) => entry.manifest.id === id) ?? null,
    )
  }

  async resolve(id: string): Promise<TemplateEntry | null> {
    const found = await this.find(id)
    if (found) return found
    return this.find(TEMPLATE_DEFAULT_ID)
  }

  async asset(id: string, file: string): Promise<TemplateAsset | null> {
    const entry = await this.find(id)
    if (entry?.manifest.preview !== file) return null
    return { path: `${entry.directory}/${file}`, mime: 'image/webp' }
  }
}
