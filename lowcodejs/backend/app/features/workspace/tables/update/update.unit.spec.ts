import { TABLE_PROFILE } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserRepository } from '#repositories/user/user.repository'
import { DateFake } from '#services/date/date.fake'
import RowService from '#services/row/row.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER_ID,
  seedTable,
  TABLE_NOW,
  tableMocks,
} from '#tests/table-fixtures'

import WorkspaceTableUpdateUseCase from './update.use-case'

const EDITOR_ID = '0000000000000000000000bb'
const HEIR_ID = '0000000000000000000000cc'

const METHODS = {
  onLoad: { code: null },
  beforeSave: { code: 'novo()' },
  afterSave: { code: null },
}

/**
 * The data collection renames, as the lifecycle recorded them, and the slug
 * each relationship definition side was repointed to.
 */
type World = { readonly renames: string[]; readonly repoints: string[] }

function setup(
  tables: TableMemoryRepository,
  options: {
    readonly privileged?: boolean
    readonly renameFails?: boolean
  } = {},
): { world: World; useCase: WorkspaceTableUpdateUseCase } {
  const world: World = { renames: [], repoints: [] }
  const useCase = configureServiceTest({
    service: WorkspaceTableUpdateUseCase,
    mocks: [
      ...tableMocks(tables, new FieldMemoryRepository()),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(RowRepository, new RowMemoryRepository()),
      provide(TableLifecycleService, {
        rename: async (from: string, to: string): Promise<void> => {
          if (options.renameFails) throw new Error('rename failed')
          world.renames.push(`${from}->${to}`)
        },
      }),
      provide(UserGroupAuthorityService, {
        isPrivileged: async (): Promise<boolean> => options.privileged === true,
      }),
      provide(SlugService, new SlugService(new DateFake(TABLE_NOW))),
      provide(UserRepository, {
        findActiveView: async (): Promise<null> => null,
      }),
      provide(TableRepository, tables),
      provide(FieldRepository, new FieldMemoryRepository()),
      provide(RowService, {
        regenerateSlugs: async (): Promise<void> => undefined,
      }),
      provide(RelationshipDefinitionRepository, {
        repointTableSlug: async (
          side: string,
          _tableId: string,
          slug: string,
        ): Promise<void> => {
          world.repoints.push(`${side}:${slug}`)
        },
      }),
    ],
  })
  return { world, useCase }
}

function body(table: Table): {
  name: string
  description: string | null
  logo: string | null
  methods: typeof METHODS
  routeSlug: string
} {
  return {
    name: table.name,
    description: table.description,
    logo: null,
    methods: METHODS,
    routeSlug: table.slug,
  }
}

describe('tables > update', () => {
  it('refuses an owner change by a member that cannot assign', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { slug: 'clientes' })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      owner: HEIR_ID,
      actor: actorOf(EDITOR_ID),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'OWNER_CHANGE_FORBIDDEN',
    })
    expect((await tables.detail(table._id))?.owner._id).toBe(OWNER_ID)
  })

  it('renames the table, the data collection and keeps member profiles for an editor', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, {
      name: 'Clientes',
      slug: 'clientes',
      members: [
        { user: OWNER_ID, profile: TABLE_PROFILE.OWNER },
        { user: EDITOR_ID, profile: TABLE_PROFILE.EDITOR },
      ],
    })
    const { world, useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      name: 'Pessoas',
      description: 'Base',
      members: [
        { user: OWNER_ID, profile: TABLE_PROFILE.OWNER },
        { user: EDITOR_ID, profile: TABLE_PROFILE.OWNER },
      ],
      actor: actorOf(EDITOR_ID),
    })

    expect(result.isRight()).toBe(true)
    expect(world.renames).toEqual(['clientes->pessoas'])
    const stored = await tables.detail(table._id)
    expect(stored).toMatchObject({
      name: 'Pessoas',
      slug: 'pessoas',
      description: 'Base',
      members: [
        { user: OWNER_ID, profile: TABLE_PROFILE.OWNER },
        { user: EDITOR_ID, profile: TABLE_PROFILE.EDITOR },
      ],
    })
    // The scripts stay: an editor does not change server code.
    expect(stored?.methods.beforeSave.code).toBeNull()
  })

  it('a failed collection rename puts the table and the references back', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { name: 'Clientes', slug: 'clientes' })
    const { world, useCase } = setup(tables, { renameFails: true })

    const result = await useCase.execute({
      ...body(table),
      name: 'Pessoas',
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_TABLE_UPDATE_ERROR',
    })
    expect(await tables.detail(table._id)).toMatchObject({
      name: 'Clientes',
      slug: 'clientes',
    })
    expect(world.repoints).toEqual([
      'source:pessoas',
      'target:pessoas',
      'source:clientes',
      'target:clientes',
    ])
  })

  it('hands the table over for the owner, the new owner the only OWNER', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { slug: 'clientes' })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      owner: HEIR_ID,
      actor: actorOf(OWNER_ID),
      actorIsOwner: true,
    })

    expect(result.isRight()).toBe(true)
    const stored = await tables.detail(table._id)
    expect(stored?.owner._id).toBe(HEIR_ID)
    expect(stored?.members).toEqual([
      { user: HEIR_ID, profile: TABLE_PROFILE.OWNER },
    ])
    expect(stored?.methods).toEqual(METHODS)
  })

  it('answers 409 TABLE_ALREADY_EXISTS when the new slug is held, trash included', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { name: 'Clientes', slug: 'clientes' })
    seedTable(tables, {
      slug: 'pessoas',
      owner: UserFactory.makeUser({ _id: HEIR_ID }),
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    const { world, useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      name: 'Pessoas',
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_ALREADY_EXISTS',
    })
    expect(world.renames).toEqual([])
    expect((await tables.detail(table._id))?.slug).toBe('clientes')
  })

  it('answers 422 INVALID_TABLE_SLUG for a rename to a reserved slug', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { slug: 'clientes' })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      name: 'Paginated',
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_TABLE_SLUG',
    })
  })

  it('answers 404 TABLE_NOT_FOUND for a trashed table', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, {
      slug: 'clientes',
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('takes only a new order of the fields of a stored group', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, {
      slug: 'clientes',
      groups: [
        {
          _id: 'grupo-1',
          slug: 'itens',
          name: 'Itens',
          fields: [],
          _schema: {},
        },
      ],
    })
    const { useCase } = setup(tables)

    const result = await useCase.execute({
      ...body(table),
      groups: [{ slug: 'outro', name: 'Outro', fields: ['x'], _schema: {} }],
      actor: actorOf(OWNER_ID),
    })

    expect(result.isRight()).toBe(true)
    expect((await tables.detail(table._id))?.groups).toMatchObject([
      { slug: 'itens', name: 'Itens' },
    ])
  })
})
