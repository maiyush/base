import { describe, expect, it } from 'vitest'

import { MigrationRunner } from './migration-runner'

/**
 * F8-17: `--force` re-ran the permission grants (35, 53, 55, 58),
 * and each one gave the group back the capability the operator had removed
 * later. An applied grant does not re-run, not even forced.
 */
describe('migration-runner: --force', () => {
  it.each([
    'MIGRATION_GRANT_MANAGE_WORKSPACE_AT',
    'MIGRATION_GRANT_TOOL_CAPABILITIES_AT',
    'MIGRATION_GRANT_PASSWORD_VAULT_AT',
    'MIGRATION_GRANT_BPM_MODELER_AT',
  ])('does not re-run the %s grant', (marker) => {
    expect(MigrationRunner.forceApplies([marker], true)).toBe(false)
  })

  it('re-runs a regular migration', () => {
    expect(
      MigrationRunner.forceApplies(['MIGRATION_BACKFILL_ROW_STATUS_AT'], true),
    ).toBe(true)
  })

  it('without --force, nothing re-runs', () => {
    expect(
      MigrationRunner.forceApplies(['MIGRATION_BACKFILL_ROW_STATUS_AT'], false),
    ).toBe(false)
  })
})
