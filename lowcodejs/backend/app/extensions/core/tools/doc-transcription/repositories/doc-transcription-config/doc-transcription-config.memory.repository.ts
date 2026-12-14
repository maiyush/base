import type { DocTranscriptionConfig } from '#extensions/core/tools/doc-transcription/doc-transcription.types'

import { DocTranscriptionConfigRepository } from './doc-transcription-config.repository'

/**
 * `DocTranscriptionConfigRepository` over a `Map` keyed by plane, for the
 * use-case unit specs (`domain.md` §5.3). Reads and writes go through
 * `structuredClone`, so a spec never changes the "database" by reference.
 */
export class DocTranscriptionConfigMemoryRepository extends DocTranscriptionConfigRepository {
  private readonly rows = new Map<string, DocTranscriptionConfig>()

  async findCurrent(): Promise<DocTranscriptionConfig | null> {
    const row = this.rows.get(this.planeId())
    if (!row) return null
    return structuredClone(row)
  }

  async createCurrent(): Promise<DocTranscriptionConfig> {
    return this.write(DocTranscriptionConfigMemoryRepository.empty())
  }

  async saveCurrent(
    patch: Partial<DocTranscriptionConfig>,
  ): Promise<DocTranscriptionConfig> {
    const current =
      (await this.findCurrent()) ??
      DocTranscriptionConfigMemoryRepository.empty()
    return this.write({ ...current, ...structuredClone(patch) })
  }

  /** The config as the model's defaults make it. */
  private static empty(): DocTranscriptionConfig {
    return { apiUrl: null, apiKey: null, model: null, documentTypes: [] }
  }

  private write(config: DocTranscriptionConfig): DocTranscriptionConfig {
    this.rows.set(this.planeId(), structuredClone(config))
    return structuredClone(config)
  }
}
