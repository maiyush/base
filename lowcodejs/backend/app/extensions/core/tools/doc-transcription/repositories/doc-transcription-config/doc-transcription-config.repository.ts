import { TenantScope } from '#core/tenant-scope'
import type { DocTranscriptionConfig } from '#extensions/core/tools/doc-transcription/doc-transcription.types'

/**
 * The config of the document transcriber (`domain.md` §5): one per **plane**
 * (the installation and each workspace), the `_id` derived from it. The
 * credential comes and goes as stored -- sealed; opening it is the
 * `DocTranscriptionConfigService`'s job.
 */
export abstract class DocTranscriptionConfigRepository {
  /** The `_id` of the installation's config. */
  static readonly INSTALLATION_ID = 'singleton'

  /**
   * The `_id` of the current plane's config: the workspace id, or `singleton`
   * on the installation. With a fixed `_id` the second workspace to save took
   * a duplicate key error. `currentWorkspaceId()` does not throw outside a
   * workspace: the scope filter, which runs in the query, keeps it closed.
   */
  protected planeId(): string {
    return (
      TenantScope.currentWorkspaceId() ??
      DocTranscriptionConfigRepository.INSTALLATION_ID
    )
  }

  /** The current plane's config, or `null` before there is one. */
  abstract findCurrent(): Promise<DocTranscriptionConfig | null>

  /** Creates the current plane's config, empty. */
  abstract createCurrent(): Promise<DocTranscriptionConfig>

  /** Writes `patch` on the current plane's config, creating it when missing. */
  abstract saveCurrent(
    patch: Partial<DocTranscriptionConfig>,
  ): Promise<DocTranscriptionConfig>
}
