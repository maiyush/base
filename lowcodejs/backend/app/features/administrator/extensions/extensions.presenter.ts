import type { Extension as ExtensionRecord } from '@lowcodejs/shared'

import type { Extension } from '#domain/extension/extension.entity'

/** Extension entity → the response shapes of the extension actions. */
export class ExtensionPresenter {
  /**
   * The catalog entry as the response declares it, before the workspace
   * state is merged on top (`ExtensionStateService.mergeOne`).
   */
  static catalog(extension: Extension): ExtensionRecord {
    const { id, createdAt, ...rest } = extension.snapshot()
    return { _id: id, ...rest, createdAt: createdAt ?? new Date(0) }
  }
}
