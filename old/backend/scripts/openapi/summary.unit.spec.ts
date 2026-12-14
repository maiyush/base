import { globSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ACTION_SUMMARY } from './emit'

/**
 * An action in `ACTION_SUMMARY` gets its summary derived from the folder and
 * the tag; writing one in `docs` repeats it and ages apart from it. Only the
 * routes where the derivation reads wrong keep their own, with the reason in a
 * comment next to it.
 */
const WRONG_DERIVATION: ReadonlyArray<string> = [
  'administrator/users/bulk-update',
  'administrator/workspace-groups/list',
  'administrator/workspace-members/list',
  'documentation/openapi/show',
  'public/settings/show',
  'workspace/ai-accesses/create',
  'workspace/ai-accesses/list',
  'workspace/files/create',
  'workspace/files/delete',
  'workspace/relationships/reorder',
]

describe('controller summary', () => {
  it('is written only where the derived summary would be wrong', () => {
    const written = globSync('app/features/*/*/*/*.controller.ts')
      .filter(
        (file) => basename(file) === `${basename(dirname(file))}.controller.ts`,
      )
      .filter((file) => basename(dirname(file)) in ACTION_SUMMARY)
      .filter((file) => /^\s*summary:/m.test(readFileSync(file, 'utf8')))
      .map((file) => dirname(file).replace(/^app\/features\//, ''))
      .sort()

    expect(written).toEqual([...WRONG_DERIVATION].sort())
  })
})
