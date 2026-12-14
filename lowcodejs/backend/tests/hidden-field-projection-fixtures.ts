import type { Row, Table } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { ModelCast } from '#repositories/shared/model-cast'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import type { FieldVisibilityInput } from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowEngagementService from '#services/row-engagement/row-engagement.service'
import RowFieldService from '#services/row-field/row-field.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

/**
 * A table with a hidden field and the two interaction fields (reaction and
 * rating), for the specs that check that the interaction response projects
 * what `GET /rows/:_id` hides.
 */
/** The slug visibility hides. */
export const HIDDEN_SLUG = 'salario'

const TABLE: Table = TableFactory.makeTable({
  _id: 'tbl-1',
  fields: [
    FieldFactory.makeTextShortField({ slug: HIDDEN_SLUG }),
    FieldFactory.makeReactionField({ slug: 'reacoes' }),
    FieldFactory.makeEvaluationField({ slug: 'notas' }),
  ],
})

// Partial doubles: `provide` forwards through a `Proxy`, so what the case
// reaches is enough. The use-case only reads the active table, which returns the fixture.
const tables = {
  activeDetail: async (): Promise<Table> => TABLE,
  activeDetailBySlug: async (): Promise<Table> => TABLE,
}

/** Hides the combined slug and records the requested context. */
export class StubFieldVisibility implements Pick<
  FieldVisibilityService,
  'hiddenSlugs' | 'project'
> {
  contexts: string[] = []

  async hiddenSlugs(input: FieldVisibilityInput): Promise<Set<string>> {
    this.contexts.push(input.context)
    return new Set([HIDDEN_SLUG])
  }

  project<T extends object>(target: T, hidden: Set<string>): T {
    for (const slug of hidden) {
      if (this.hasKey(target, slug)) delete target[slug]
    }
    return target
  }

  private hasKey<T extends object>(
    target: T,
    key: string,
  ): key is keyof T & string {
    return key in target
  }
}

/**
 * The row the votes land on. Only `findOne`/`findOneAndUpdate` are reached;
 * the vote ids the swap writes stay here, so a spec reads the real state.
 */
export class StubVoteRow {
  private votes: Record<string, string[]> = {}

  async findOne(): Promise<Row> {
    return makeRow({
      _id: 'row-1',
      [HIDDEN_SLUG]: 'segredo',
      ...structuredClone(this.votes),
    })
  }

  /**
   * The compare-and-set of the swap: the update lands only if the filter's list is
   * still the one stored (an absent list is `{ $in: [null, []] }`).
   */
  async findOneAndUpdate(
    _table: unknown,
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
  ): Promise<Row | null> {
    const set = update.$set
    if (!ModelCast.isPlainObject(set)) return null
    const [field] = Object.keys(set)
    if (field === undefined) return null
    const expected = filter[field]
    const stored = this.votes[field] ?? []
    if (
      Array.isArray(expected) &&
      expected.map(String).join() !== stored.join()
    )
      return null
    if (!Array.isArray(expected) && stored.length > 0) return null
    const value = set[field]
    let ids: string[] = []
    if (Array.isArray(value)) ids = value.map(String)
    this.votes[field] = ids
    return this.findOne()
  }

  /** The vote ids the row keeps in `field`. */
  idsIn(field: string): string[] {
    return [...(this.votes[field] ?? [])]
  }
}

// `maskPasswords` has no effect on a text field.
const secrecy = {
  maskPasswords: (): void => undefined,
  maskRow: (): void => undefined,
}

// The transform is the identity here.
const engagement = {
  transform: (row: Row): Row => row,
}

/**
 * The real guard over `row`: it loads the row itself (`findReadableRow`), so it
 * reads the same stub the use-case votes on. Each id in `hiddenRowIds` is a row
 * the actor cannot read; with none, no plugin is bound and every row is allowed.
 */
function voteRowGuard(
  row: StubVoteRow,
  hiddenRowIds: ReadonlyArray<string>,
): RowAccessGuardService {
  const world = new MemoryWorld()
  const guard = world.build(RowAccessGuardService, [provide(RowService, row)])
  if (hiddenRowIds.length === 0) return guard
  const restrictions = world.restrictRows()
  for (const id of hiddenRowIds) restrictions.hidden.add(id)
  guard.register(restrictions.guard())
  return guard
}

/**
 * The dependencies common to the reaction and rating use-cases, swapped through the
 * contract token in `configureServiceTest` (docs/Testing.md).
 */
export function hiddenFieldMocks(
  visibility: StubFieldVisibility,
  row: StubVoteRow = new StubVoteRow(),
  hiddenRowIds: ReadonlyArray<string> = [],
): ServiceMock[] {
  return [
    provide(RowService, row),
    provide(RowSecrecyService, secrecy),
    provide(RowEngagementService, engagement),
    provide(RowAccessGuardService, voteRowGuard(row, hiddenRowIds)),
    provide(FieldVisibilityService, visibility),
    // The two real services over the doubles: the top-level projection lives
    // in `projectDetail`, and the input swap in `replaceUserEntry`.
    provide(
      RowNestedProjectionService,
      configureServiceTest({
        service: RowNestedProjectionService,
        mocks: [
          provide(FieldVisibilityService, visibility),
          provide(TableRepository, tables),
          // Only a RELATIONSHIP field reaches the permission; none here.
          provide(PermissionService, {}),
        ],
      }),
    ),
    provide(
      RowFieldService,
      configureServiceTest({
        service: RowFieldService,
        mocks: [provide(RowService, row)],
      }),
    ),
    provide(TableRepository, tables),
  ]
}
