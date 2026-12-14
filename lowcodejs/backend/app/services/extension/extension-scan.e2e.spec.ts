import { globSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import type { ExtensionContract } from '#services/extension/extension.contract'
import ExtensionService from '#services/extension/extension.service'
import { fromContainer } from '#tests/di-fixtures'

const extensions = fromContainer<ExtensionContract>(ExtensionService)

/**
 * The extension scan walks the tree with the bootstrap's own `listModuleFiles`.
 * Every `manifest.json` under `<pkg>/<type folder>/<id>/` must still be read:
 * the expected count comes from an independent glob over the same tree.
 */
describe('extension scan', () => {
  it('reads every manifest found on disk', async () => {
    const onDisk = globSync(
      'app/extensions/*/{plugins,modules,tools}/*/manifest.json',
    )

    const result = await extensions().load()

    expect(onDisk.length).toBeGreaterThan(0)
    expect(result.loaded + result.invalid).toBe(onDisk.length)
    expect(result.invalid).toBe(0)
  })
})
