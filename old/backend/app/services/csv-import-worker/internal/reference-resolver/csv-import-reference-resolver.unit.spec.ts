import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, Group, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { GroupFactory } from '#database/factories/group.factory'
import { UserFactory } from '#database/factories/user.factory'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import ReferenceResolverService from '#services/csv-import-worker/internal/reference-resolver/reference-resolver.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide } from '#tests/di-fixtures'

/**
 * The CSV import silently ignored the USER (Responsavel) and USER_GROUP
 * (Equipes) columns: the export writes the name, and the import did not know how to go back. The
 * resolver accepts the user e-mail or name and the group name or slug; what
 * does not match (or matches more than one) becomes a reason, which the worker records as a
 * row error.
 */

const ANA = '64f0000000000000000000a1'
const ANA_HOMONIMA = '64f0000000000000000000a2'
const BRUNO = '64f0000000000000000000b1'
const FORA = '64f0000000000000000000c1'
const VENDAS = '64f0000000000000000000d1'
const SUPORTE = '64f0000000000000000000d2'

function user(_id: string, name: string, email: string): User {
  return UserFactory.makeUser({ _id, name, email })
}

function group(_id: string, name: string, slug: string): Group {
  return GroupFactory.makeGroup({ _id, name, slug })
}

function field(type: Field['type'], slug: string): Field {
  return FieldFactory.makeField({ type, slug, name: slug })
}

const USERS = [
  user(ANA, 'Ana Souza', 'ana@x.com'),
  user(ANA_HOMONIMA, 'Ana Souza', 'ana.souza@x.com'),
  user(BRUNO, 'Bruno', 'bruno@x.com'),
  user(FORA, 'Fora do Ambiente', 'fora@x.com'),
]

const GROUPS = [
  group(VENDAS, 'Vendas', 'vendas'),
  group(SUPORTE, 'Suporte Técnico', 'suporte'),
]

/** Lists the request so the spec can see the member cut that arrived. */
const calls: Array<string[] | null> = []

const fakeUser = {
  async findActiveByReferences(
    references: string[],
    within: string[] | null,
  ): Promise<User[]> {
    calls.push(within)
    const wanted = new Set(references.map((value) => value.toLowerCase()))
    return USERS.filter((candidate) => {
      if (within && !within.includes(candidate._id)) return false
      return (
        wanted.has(candidate._id) ||
        wanted.has(candidate.email.toLowerCase()) ||
        wanted.has(candidate.name.toLowerCase())
      )
    })
  },
}

const fakeGroup = {
  async findActiveByReferences(references: string[]): Promise<Group[]> {
    const wanted = new Set(references.map((value) => value.toLowerCase()))
    return GROUPS.filter(
      (candidate) =>
        wanted.has(candidate._id) ||
        wanted.has(candidate.slug.toLowerCase()) ||
        wanted.has(candidate.name.toLowerCase()),
    )
  },
}

const fakeWorkspace = {
  async currentPlaneMemberIds(): Promise<string[] | null> {
    return [ANA, ANA_HOMONIMA, BRUNO]
  },
}

const resolver = configureServiceTest({
  service: ReferenceResolverService,
  mocks: [
    provide(UserRepository, fakeUser),
    provide(UserGroupRepository, fakeGroup),
    provide(WorkspaceService, fakeWorkspace),
  ],
})

async function build(
  rows: Array<Record<string, string>>,
): ReturnType<ReferenceResolverService['build']> {
  const fieldMap = new Map<string, Field>([
    ['Responsável', field(FIELD_TYPE.USER, 'responsavel')],
    ['Equipes', field(FIELD_TYPE.USER_GROUP, 'equipes')],
    ['Titulo', field(FIELD_TYPE.TEXT_SHORT, 'titulo')],
  ])
  return resolver.build(rows, fieldMap)
}

describe('csv-import > ReferenceResolver', () => {
  it('only builds a resolver for USER and USER_GROUP columns', async () => {
    const resolvers = await build([{ Responsável: 'bruno@x.com' }])
    expect([...resolvers.keys()]).toEqual(['Responsável', 'Equipes'])
  })

  it('user by e-mail and by name, case-insensitive, with ; for multiples', async () => {
    const resolvers = await build([
      { Responsável: 'BRUNO@x.com; ana@x.com' },
      { Responsável: 'bruno' },
    ])
    const resolve = resolvers.get('Responsável')
    expect(resolve?.('BRUNO@x.com; ana@x.com')).toEqual({
      ids: [BRUNO, ANA],
      problems: [],
    })
    expect(resolve?.('bruno')).toEqual({ ids: [BRUNO], problems: [] })
  })

  it('user only matches among the environment members', async () => {
    calls.length = 0
    const resolvers = await build([{ Responsável: 'fora@x.com' }])
    expect(calls).toEqual([[ANA, ANA_HOMONIMA, BRUNO]])
    expect(resolvers.get('Responsável')?.('fora@x.com')).toEqual({
      ids: [],
      problems: [
        {
          key: 'row.job_user_reference_not_found',
          params: { value: 'fora@x.com' },
        },
      ],
    })
  })

  it('the name of two users is ambiguous; the e-mail resolves it', async () => {
    const resolvers = await build([
      { Responsável: 'Ana Souza' },
      { Responsável: 'ana.souza@x.com' },
    ])
    const resolve = resolvers.get('Responsável')
    expect(resolve?.('Ana Souza')).toEqual({
      ids: [],
      problems: [
        {
          key: 'row.job_user_reference_ambiguous',
          params: { value: 'Ana Souza' },
        },
      ],
    })
    expect(resolve?.('ana.souza@x.com')).toEqual({
      ids: [ANA_HOMONIMA],
      problems: [],
    })
  })

  it('group by name or slug; what does not match becomes a reason', async () => {
    const resolvers = await build([{ Equipes: 'Vendas; suporte; Marketing' }])
    expect(resolvers.get('Equipes')?.('Vendas; suporte; Marketing')).toEqual({
      ids: [VENDAS, SUPORTE],
      problems: [
        {
          key: 'row.job_group_reference_not_found',
          params: { value: 'Marketing' },
        },
      ],
    })
  })

  it('group by name with different accent and case', async () => {
    const resolvers = await build([{ Equipes: 'suporte técnico' }])
    expect(resolvers.get('Equipes')?.('suporte técnico')).toEqual({
      ids: [SUPORTE],
      problems: [],
    })
  })

  it('a repeated id in the same cell goes in once', async () => {
    const resolvers = await build([{ Equipes: 'vendas; Vendas' }])
    expect(resolvers.get('Equipes')?.('vendas; Vendas')).toEqual({
      ids: [VENDAS],
      problems: [],
    })
  })
})
