/// <reference types="vite/client" />
import type { Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import { provide } from '#tests/di-fixtures'
import {
  type StubFieldVisibility,
  stubFieldVisibility,
} from '#tests/unit-fixtures'

import { RowGroupUseCase, type TableGroupActor } from './_shared.row-group.base'

/**
 * `resolveGroup` resolved the group **only** by `field.group.slug`, without
 * looking at the binding of the FIELD_GROUP field itself.
 *
 * A group that `row/rows` removes whole from the JSON (NOBODY binding in the context)
 * stayed readable item by item through `GET /rows/:rowId/groups/:groupSlug` — and
 * writable through `POST`. Since `resolveGroup` is the point through which the eight
 * `row/group` use-cases come in, the cut has to be in it.
 *
 * 404 and not 403 on purpose: 403 tells that the group exists.
 */

const GROUP_FIELD = FieldFactory.makeFieldGroupField('anexos')
const TABLE = TableFactory.makeTable({
  fields: [FieldFactory.makeTextShortField({ slug: 'nome' }), GROUP_FIELD],
})

/** The table of the route, in the memory repository. */
function tablesWith(table: Table): TableMemoryRepository {
  const tables = new TableMemoryRepository()
  tables.seed(table)
  return tables
}

/** A group row action reduced to the lookup the base gives it. */
@Service()
class GroupLookupProbe extends RowGroupUseCase {
  constructor(
    protected readonly tables: TableRepository,
    protected readonly fieldVisibility: FieldVisibilityService,
  ) {
    super()
  }

  lookup(
    tableSlug: string,
    groupSlug: string,
    actor: TableGroupActor,
  ): ReturnType<RowGroupUseCase['resolveGroup']> {
    return this.resolveGroup(tableSlug, groupSlug, actor)
  }
}

function makeService(hidden: string[]): {
  service: GroupLookupProbe
  visibility: StubFieldVisibility
} {
  // Records the requested context and hides what the test says to hide.
  const visibility = stubFieldVisibility(hidden)
  const service = configureServiceTest({
    service: GroupLookupProbe,
    mocks: [
      provide(TableRepository, tablesWith(TABLE)),
      provide(FieldVisibilityService, visibility),
    ],
  })
  return { service, visibility }
}

describe('RowGroupUseCase > resolveGroup respects the group field binding', () => {
  it('returns the group when the field is visible to the actor', async () => {
    const { service, visibility } = makeService([])

    const resolved = await service.lookup('tabela', 'anexos', {
      context: 'detail',
      actorUserId: 'user-1',
    })

    expect(resolved.isRight()).toBe(true)
    expect(visibility.contexts).toEqual(['detail'])
  })

  it('returns 404 when the group field is hidden from the actor', async () => {
    const { service } = makeService(['anexos'])

    const resolved = await service.lookup('tabela', 'anexos', {
      context: 'form',
      actorUserId: 'user-1',
    })

    expect(resolved.isLeft()).toBe(true)
    expect(resolved.value).toEqual({ code: 'GROUP_NOT_FOUND' })
  })

  it('table owner and administrator keep passing', async () => {
    const { service } = makeService([])

    const resolved = await service.lookup('tabela', 'anexos', {
      context: 'list',
      isOwner: true,
    })

    expect(resolved.isRight()).toBe(true)
  })
})
