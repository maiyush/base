import { describe, expect, it } from 'vitest'

import { ScopeCheck } from '#scripts/scope-check'

/**
 * A scoped model whose documents miss the workspace stamp only shows on the
 * installation. The declaration step catches a new model that forgets
 * `scoped: true` before any document exists.
 */
describe('ScopeCheck.declarationOutcome', () => {
  it('skips a file without a model definition', () => {
    expect(
      ScopeCheck.declarationOutcome(
        'app/models/_helpers.ts',
        'export const x = 1',
      ),
    ).toBe('not-a-model')
  })

  it('accepts a model that declares scoped: true', () => {
    const source = `export const Row = defineModel<Row>({
  collection: 'rows',
  scoped: true,
})`

    expect(ScopeCheck.declarationOutcome('app/models/row.ts', source)).toBe(
      'scoped',
    )
  })

  it('does not take a comment that cites the plugin as the declaration', () => {
    const source = `// not scoped: true here, see workspaceScope
export const Thing = defineModel<IThing>({ collection: 'things' })`

    expect(ScopeCheck.declarationOutcome('app/models/thing.ts', source)).toBe(
      'missing',
    )
  })

  it('accepts a global model with a recorded reason', () => {
    const source = `export const Workspace = defineModel<Workspace>({
  collection: 'workspaces',
})`

    expect(
      ScopeCheck.declarationOutcome('app/models/workspace.ts', source),
    ).toBe('global-by-design')
  })

  it('does not exempt an extension model that only shares the basename of a global one', () => {
    // The exemption was by basename: app/models' `user.ts`/`setting.ts`
    // released any homonymous `*.model.ts` swept in app/extensions.
    const source = `export const Plan = defineModel<IPlan>({ collection: 'plans' })`

    expect(
      ScopeCheck.declarationOutcome(
        'app/extensions/billing/import-plan.model.ts',
        source,
      ),
    ).toBe('missing')
    expect(
      ScopeCheck.declarationOutcome(
        'app/extensions/core/tools/installation-import/models/import-plan.ts',
        source,
      ),
    ).toBe('global-by-design')
  })

  it('fails a new model without scope and without a reason', () => {
    const source = `export const Invoice = defineModel<IInvoice>({
  collection: 'invoices',
})`

    expect(
      ScopeCheck.declarationOutcome(
        'app/extensions/billing/invoice.model.ts',
        source,
      ),
    ).toBe('missing')
  })
})

/**
 * F8-12: only the document from before the conversion was enforced, and today's
 * regression (a new document written with `workspace: null`) went through. Except for the
 * collections the installation plane writes on purpose, `null` always
 * fails.
 */
describe('ScopeCheck.unstampedFilter', () => {
  const converted = new Date('2026-01-01T00:00:00Z')

  it('fails every null in a collection that never has it', () => {
    expect(ScopeCheck.unstampedFilter('tables', converted)).toEqual({
      workspace: null,
    })
  })

  it('only enforces the pre-conversion one where the installation writes null', () => {
    for (const collection of ['logs', 'error_logs', 'storage']) {
      expect(ScopeCheck.unstampedFilter(collection, converted)).toEqual({
        workspace: null,
        createdAt: { $lt: converted },
      })
    }
  })
})
