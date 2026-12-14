import { EXTENSION_TYPE } from '@lowcodejs/shared'
import type { Extension, Row, RowPayload } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import { TableFactory } from '#database/factories/table.factory'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type {
  GuardAccessDecision,
  GuardEvalContext,
  GuardWriteDecision,
  RowAccessGuard,
} from '#services/row-access-guard/row-access-guard.service'
import TypeGuardService from '#services/type-guard/type-guard.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'
import { guardContext, makeRow } from '#tests/row-access-guard-fixtures'

/**
 * C19: the row guard failed **open** through silent paths. Turning off
 * the extension through `PATCH /extensions/:id/toggle` (only `MANAGE_TOOLS`) erased the
 * ACL of a protected table without a log and without a symptom: `composeListQuery`
 * returned the base query, `composeReadDecision` returned `true` and
 * `composeWriteDecision` returned `allow`.
 *
 * The fix is **conditional**, and decision #2 rules: a table without
 * any configuration stays open — it is most of them. Only the table that
 * **has** a configured guard and whose guard vanished starts denying.
 */

const TABLE_ID = 'table-sigilosa'
const PLUGIN_KEY = 'core:row-access'

/** Minimal restrictive guard: denies what is marked as confidential. */
const secrecyGuard: RowAccessGuard = {
  pluginKey: PLUGIN_KEY,
  category: 'restrictive',
  supportsScopeAll: false,
  canRead(row: Row): GuardAccessDecision {
    if (row.visibility === 'CONFIDENTIAL') return 'deny'
    return 'abstain'
  },
  canWrite(): GuardWriteDecision {
    return { decision: 'deny', reason: 'ROW_WRITE_RESTRICTED' }
  },
  adjustListQuery() {
    return { visibility: { $ne: 'CONFIDENTIAL' } }
  },
  sanitizeWritePayload(payload) {
    return payload
  },
  async onTableBound() {
    throw new Error('não usado neste spec')
  },
}

function makeExtension(overrides: Partial<Extension>): Extension {
  return {
    _id: 'extension-row-access',
    createdAt: new Date(),
    updatedAt: null,
    trashedAt: null,
    trashed: false,
    pkg: 'core',
    type: EXTENSION_TYPE.PLUGIN,
    extensionId: 'row-access',
    name: 'Row Access',
    description: null,
    version: '1.0.0',
    author: null,
    icon: null,
    image: null,
    slots: [],
    route: null,
    configRoute: null,
    submenu: null,
    enabled: true,
    available: true,
    tableScope: { mode: 'specific', tableIds: [TABLE_ID] },
    tableSettings: { [TABLE_ID]: {} },
    manifestSnapshot: { placement: { kind: 'row-access-guard' } },
    requires: {},
    permissions: { view: [] },
    ...overrides,
  }
}

/**
 * `userGroup`, `rowService` and `user` only serve `resolveContext`, and this spec
 * builds the context by hand: none of their methods is called.
 */
const unused = {}

/**
 * The guard comes out of the container, as the fastify-decorators doc says to test a
 * `@Service` (`configureServiceTest`, docs/Testing.md): each dependency is
 * swapped for the contract **token**. `ExtensionState` and `ForumChannel` are the
 * real ones, also built by the container; only the extensions catalog is a
 * double, which is the `useValue` itself.
 */
function buildGuard(catalog: Extension[]): RowAccessGuardService {
  const extensionState = configureServiceTest({
    service: ExtensionStateService,
    mocks: [
      // The catalog as the spec builds it, without the query cut.
      provide(ExtensionRepository, {
        listCatalog: async (): Promise<Extension[]> => catalog,
      }),
      // No per-environment state: every extension stays at the factory default.
      provide(
        ExtensionWorkspaceStateRepository,
        new ExtensionWorkspaceStateMemoryRepository(),
      ),
      // Only the deleted-table filter of the scope queries it.
      provide(TableRepository, unused),
    ],
  })
  const forumChannel = configureServiceTest({
    service: ForumChannelService,
    mocks: [
      provide(
        TypeGuardService,
        configureServiceTest({ service: TypeGuardService }),
      ),
    ],
  })

  return configureServiceTest({
    service: RowAccessGuardService,
    mocks: [
      provide(UserGroupAuthorityService, unused),
      provide(RowService, unused),
      provide(ExtensionStateService, extensionState),
      provide(UserRepository, unused),
      provide(ForumChannelService, forumChannel),
    ],
  })
}

function makeService(catalog: Extension[]): RowAccessGuardService {
  const service = buildGuard(catalog)
  service.register(secrecyGuard)
  return service
}

const ctx = guardContext({ userId: 'user-comum' })

// The guard of this spec ignores the table.
const table = TableFactory.makeTable({ _id: TABLE_ID })

const secretRow = makeRow({ _id: 'row-1', visibility: 'CONFIDENTIAL' })
const EMPTY_PAYLOAD: RowPayload = {}

describe('row access guard: conditional fail-closed', () => {
  it('turning off the extension does NOT release the confidential row', async () => {
    const service = makeService([makeExtension({ enabled: false })])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)

    const write = await service.composeWriteDecision(
      TABLE_ID,
      secretRow,
      ctx,
      table,
      null,
      'update',
    )
    expect(write.decision).toBe('deny')

    const query = await service.composeListQuery(TABLE_ID, {}, ctx, table)
    expect(query.$and).toEqual([{ _id: { $in: [] } }])
  })

  it('marking the extension as unavailable does not release it either', async () => {
    const service = makeService([makeExtension({ available: false })])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)
  })

  it('a guard never registered on a configured table denies', async () => {
    const service = buildGuard([makeExtension({})])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)
  })

  it('a table without any configuration stays open (decision #2)', async () => {
    const service = makeService([
      makeExtension({
        enabled: false,
        tableScope: { mode: 'specific', tableIds: [] },
        tableSettings: {},
      }),
    ])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(true)
    expect(await service.composeListQuery(TABLE_ID, {}, ctx, table)).toEqual({})
  })

  it('an active extension with a registered guard keeps evaluating the guard', async () => {
    const service = makeService([makeExtension({})])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)
    expect(
      await service.composeReadDecision(
        TABLE_ID,
        makeRow({ _id: 'row-2', visibility: 'PUBLIC' }),
        ctx,
        table,
      ),
    ).toBe(true)
  })

  it('scope `none` is "never configured": does not enforce and does not block', async () => {
    const service = makeService([
      makeExtension({
        tableScope: { mode: 'none', tableIds: [] },
        tableSettings: {},
      }),
    ])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(true)
  })

  it('scope `none` with stored table settings fails closed (F4-10)', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
    const service = makeService([
      makeExtension({ tableScope: { mode: 'none', tableIds: [] } }),
    ])

    expect(
      await service.composeReadDecision(
        TABLE_ID,
        makeRow({ _id: 'row-2', visibility: 'PUBLIC' }),
        ctx,
        table,
      ),
    ).toBe(false)
    const query = await service.composeListQuery(TABLE_ID, {}, ctx, table)
    expect(query.$and).toEqual([{ _id: { $in: [] } }])
    expect(warn).toHaveBeenCalledWith(
      `[row-access-guard] tabela ${TABLE_ID}: ${PLUGIN_KEY} pulado: há settings gravadas, mas o escopo é 'none', acesso negado`,
    )

    warn.mockRestore()
  })

  it('explicit scope `all` on a guard without scope-all fails closed', async () => {
    const service = makeService([
      makeExtension({
        tableScope: { mode: 'all', tableIds: [] },
        tableSettings: {},
      }),
    ])

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)
    const query = await service.composeListQuery(TABLE_ID, {}, ctx, table)
    expect(query.$and).toEqual([{ _id: { $in: [] } }])
  })

  it('scope `all` on a guard that supports scope-all enforces normally', async () => {
    const service = buildGuard([
      makeExtension({
        tableScope: { mode: 'all', tableIds: [] },
        tableSettings: {},
      }),
    ])
    service.register({ ...secrecyGuard, supportsScopeAll: true })

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)
    expect(
      await service.composeReadDecision(
        TABLE_ID,
        makeRow({ _id: 'row-2', visibility: 'PUBLIC' }),
        ctx,
        table,
      ),
    ).toBe(true)
  })

  it('every guard skipped on a configured table becomes a log', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)

    const service = makeService([makeExtension({ enabled: false })])
    await service.composeReadDecision(TABLE_ID, secretRow, ctx, table)

    expect(warn).toHaveBeenCalledWith(
      `[row-access-guard] tabela ${TABLE_ID}: ${PLUGIN_KEY} pulado: extensão desativada, acesso negado`,
    )

    warn.mockRestore()
  })

  it('settings stored outside the scope are skipped with a log, without denying', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)

    const service = makeService([
      makeExtension({ tableScope: { mode: 'specific', tableIds: ['outra'] } }),
    ])

    // Stored settings, scope narrowed afterwards: a configuration contradiction,
    // not a vanished guard. Logs, but does not close.
    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(true)
    expect(warn).toHaveBeenCalledWith(
      `[row-access-guard] tabela ${TABLE_ID}: ${PLUGIN_KEY} pulado: há settings gravadas, mas a tabela está fora do escopo`,
    )

    warn.mockRestore()
  })

  it('a table without any configuration generates no log', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)

    const service = makeService([
      makeExtension({
        tableScope: { mode: 'none', tableIds: [] },
        tableSettings: {},
      }),
    ])
    await service.composeReadDecision(TABLE_ID, secretRow, ctx, table)

    expect(warn).not.toHaveBeenCalled()

    warn.mockRestore()
  })

  it('a privileged actor keeps bypassing even with the guard unavailable', async () => {
    const service = makeService([makeExtension({ enabled: false })])
    const privileged: GuardEvalContext = { ...ctx, isPrivileged: true }

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, privileged, table),
    ).toBe(true)
    expect(
      await service.composeSanitize(
        TABLE_ID,
        EMPTY_PAYLOAD,
        privileged,
        table,
        'update',
        null,
      ),
    ).toEqual(EMPTY_PAYLOAD)
  })

  /**
   * decision #8: `deny` from any guard wins. Before, the `allow` of a permissive
   * guard ended the decision and, in the listing, its fragment went in
   * with `OR` -- it opened what `row-access` closed.
   */
  it('a permissive guard does not pierce the denial of the restrictive one', async () => {
    const permissiveGuard: RowAccessGuard = {
      ...secrecyGuard,
      pluginKey: 'core:share',
      category: 'permissive',
      canRead(): GuardAccessDecision {
        return 'allow'
      },
      canWrite(): GuardWriteDecision {
        return { decision: 'allow' }
      },
      adjustListQuery() {
        return { compartilhada: true }
      },
    }
    const service = buildGuard([
      makeExtension({}),
      makeExtension({ _id: 'extension-share', extensionId: 'share' }),
    ])
    service.register(secrecyGuard)
    service.register(permissiveGuard)

    expect(
      await service.composeReadDecision(TABLE_ID, secretRow, ctx, table),
    ).toBe(false)

    const write = await service.composeWriteDecision(
      TABLE_ID,
      secretRow,
      ctx,
      table,
      EMPTY_PAYLOAD,
      'update',
    )
    expect(write.decision).toBe('deny')

    const query = await service.composeListQuery(TABLE_ID, {}, ctx, table)
    expect(query.$or).toBeUndefined()
    expect(query.$and).toEqual([
      { visibility: { $ne: 'CONFIDENTIAL' } },
      { compartilhada: true },
    ])
  })
})
