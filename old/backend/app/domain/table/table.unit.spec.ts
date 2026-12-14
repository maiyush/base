import {
  PERMISSION_TARGET,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
} from '@lowcodejs/shared'
import type { TableMethod } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { TableCreateInput, TableGroup, TableProps } from './table.entity'
import { Table } from './table.entity'

const NOW = new Date('2026-10-16T12:00:00.000Z')

const SCRIPTS: TableMethod = {
  onLoad: { code: 'load()' },
  beforeSave: { code: 'before()' },
  afterSave: { code: 'after()' },
}

function born(overrides: Partial<TableCreateInput> = {}): Table {
  return Table.create({
    id: 'table-1',
    name: 'Clientes',
    slug: 'clientes',
    owner: 'owner-1',
    ...overrides,
  })
}

function stored(overrides: Partial<TableProps> = {}): Table {
  return Table.restore({ ...born().snapshot(), ...overrides })
}

function group(slug: string, fields: string[]): TableGroup {
  return {
    id: `group-${slug}`,
    slug,
    name: slug,
    fields,
    schema: {},
    createdAt: NOW,
    updatedAt: NOW,
  }
}

describe('Table.create', () => {
  it('is born live, a list table, with the owner as the only OWNER member', () => {
    const state = born().snapshot()

    expect(state).toMatchObject({
      id: 'table-1',
      type: TABLE_TYPE.TABLE,
      style: TABLE_STYLE.LIST,
      owner: 'owner-1',
      members: [{ user: 'owner-1', profile: TABLE_PROFILE.OWNER }],
      permissions: null,
      order: null,
      rowSlugFieldId: null,
      groups: [],
      trashed: false,
      trashedAt: null,
    })
    expect(state.methods).toEqual({
      onLoad: { code: null },
      beforeSave: { code: null },
      afterSave: { code: null },
    })
  })
})

describe('Table.isOwnedBy', () => {
  it('knows the owner and an OWNER member, not the others', () => {
    const table = stored({
      members: [
        { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
        { user: 'co-owner', profile: TABLE_PROFILE.OWNER },
        { user: 'editor', profile: TABLE_PROFILE.EDITOR },
      ],
    })

    expect(table.isOwnedBy('owner-1')).toBe(true)
    expect(table.isOwnedBy('co-owner')).toBe(true)
    expect(table.isOwnedBy('editor')).toBe(false)
    expect(table.isOwnedBy(undefined)).toBe(false)
  })
})

describe('Table.assignAccess', () => {
  it('refuses an owner change by who cannot assign', () => {
    const table = stored()

    const assigned = table.assignAccess({
      actorCanAssign: false,
      owner: 'other',
      methods: SCRIPTS,
    })

    expect(assigned.isLeft()).toBe(true)
    expect(assigned.value).toEqual({ code: 'TABLE_OWNER_CHANGE_FORBIDDEN' })
    expect(table.owner).toBe('owner-1')
  })

  it('accepts the current owner as the owner of an edit by anyone', () => {
    const table = stored()

    const assigned = table.assignAccess({
      actorCanAssign: false,
      owner: 'owner-1',
      methods: SCRIPTS,
    })

    expect(assigned.isRight()).toBe(true)
  })

  it('keeps the profile each member had, and a newcomer as VIEWER, for who cannot assign', () => {
    const table = stored({
      members: [
        { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
        { user: 'editor', profile: TABLE_PROFILE.EDITOR },
      ],
    })

    table.assignAccess({
      actorCanAssign: false,
      members: [
        { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
        { user: 'editor', profile: TABLE_PROFILE.OWNER },
        { user: 'newcomer', profile: TABLE_PROFILE.ADMIN },
      ],
      methods: SCRIPTS,
    })

    expect(table.snapshot().members).toEqual([
      { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
      { user: 'editor', profile: TABLE_PROFILE.EDITOR },
      { user: 'newcomer', profile: TABLE_PROFILE.VIEWER },
    ])
  })

  it('makes a new owner the only OWNER and drops the old one', () => {
    const table = stored({
      members: [
        { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
        { user: 'editor', profile: TABLE_PROFILE.EDITOR },
        { user: 'heir', profile: TABLE_PROFILE.VIEWER },
      ],
    })

    table.assignAccess({
      actorCanAssign: true,
      owner: 'heir',
      methods: SCRIPTS,
    })

    expect(table.owner).toBe('heir')
    expect(table.snapshot().members).toEqual([
      { user: 'heir', profile: TABLE_PROFILE.OWNER },
      { user: 'editor', profile: TABLE_PROFILE.EDITOR },
    ])
  })

  it('turns another member marked OWNER into ADMIN', () => {
    const table = stored()

    table.assignAccess({
      actorCanAssign: true,
      members: [
        { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
        { user: 'friend', profile: TABLE_PROFILE.OWNER },
      ],
      methods: SCRIPTS,
    })

    expect(table.snapshot().members).toEqual([
      { user: 'owner-1', profile: TABLE_PROFILE.OWNER },
      { user: 'friend', profile: TABLE_PROFILE.ADMIN },
    ])
  })

  it('changes scripts and permissions only for who can assign', () => {
    const permissions = {
      VIEW_TABLE: { kind: PERMISSION_TARGET.PUBLIC, group: null },
    }
    const kept = stored()
    kept.assignAccess({ actorCanAssign: false, permissions, methods: SCRIPTS })
    expect(kept.snapshot().methods.onLoad.code).toBeNull()
    expect(kept.snapshot().permissions).toBeNull()

    const changed = stored()
    changed.assignAccess({
      actorCanAssign: true,
      permissions,
      methods: SCRIPTS,
    })
    expect(changed.snapshot().methods).toEqual(SCRIPTS)
    expect(changed.snapshot().permissions).toEqual(permissions)
  })
})

describe('Table.bind', () => {
  it('binds the given actions and keeps the others', () => {
    const viewRow = { kind: PERMISSION_TARGET.NOBODY, group: null }
    const table = stored({ permissions: { VIEW_ROW: viewRow } })

    table.bind({
      VIEW_TABLE: { kind: PERMISSION_TARGET.PUBLIC, group: null },
    })

    expect(table.snapshot().permissions).toEqual({
      VIEW_ROW: viewRow,
      VIEW_TABLE: { kind: PERMISSION_TARGET.PUBLIC, group: null },
    })
  })
})

describe('Table.rename', () => {
  it('refuses a new slug another table holds', () => {
    const table = stored()

    const renamed = table.rename('Pessoas', 'pessoas', { slugTaken: true })

    expect(renamed.isLeft()).toBe(true)
    expect(renamed.value).toEqual({ code: 'TABLE_SLUG_TAKEN' })
    expect(table.slug).toBe('clientes')
  })

  it('keeps its own slug whatever the context says', () => {
    const table = stored()

    const renamed = table.rename('Clientes VIP', 'clientes', {
      slugTaken: true,
    })

    expect(renamed.isRight()).toBe(true)
    expect(table.name).toBe('Clientes VIP')
  })

  it('takes a free slug', () => {
    const table = stored()

    table.rename('Pessoas', 'pessoas', { slugTaken: false })

    expect(table.snapshot()).toMatchObject({ name: 'Pessoas', slug: 'pessoas' })
  })
})

describe('Table.edit', () => {
  it('replaces what comes and keeps what does not', () => {
    const table = stored({ fieldOrderList: ['a', 'b'], rowSlugFieldId: 'a' })

    table.edit({
      description: 'Base de clientes',
      style: TABLE_STYLE.KANBAN,
      order: { field: 'b', direction: 'desc' },
    })

    expect(table.snapshot()).toMatchObject({
      description: 'Base de clientes',
      style: TABLE_STYLE.KANBAN,
      fieldOrderList: ['a', 'b'],
      order: { field: 'b', direction: 'desc' },
      rowSlugFieldId: 'a',
    })
  })

  it('clears the sort and the slug field with null', () => {
    const table = stored({
      order: { field: 'a', direction: 'asc' },
      rowSlugFieldId: 'a',
    })

    table.edit({ order: null, rowSlugFieldId: null })

    expect(table.snapshot()).toMatchObject({
      order: null,
      rowSlugFieldId: null,
    })
  })
})

describe('Table.reorderGroupFields', () => {
  it('reorders the fields of a group and marks the groups as changed', () => {
    const table = stored({ groups: [group('itens', ['a', 'b', 'c'])] })
    expect(table.groupsChanged).toBe(false)

    table.reorderGroupFields([{ slug: 'itens', fields: ['c', 'a', 'b'] }])

    expect(table.snapshot().groups[0]?.fields).toEqual(['c', 'a', 'b'])
    expect(table.groupsChanged).toBe(true)
  })

  it('ignores an order that is not a permutation, and an unknown group', () => {
    const table = stored({ groups: [group('itens', ['a', 'b'])] })

    table.reorderGroupFields([
      { slug: 'itens', fields: ['a', 'x'] },
      { slug: 'outro', fields: ['z'] },
    ])

    expect(table.snapshot().groups).toEqual([group('itens', ['a', 'b'])])
  })
})

describe('Table trash transitions', () => {
  it('goes to the trash once', () => {
    const table = stored()

    expect(table.sendToTrash(NOW).isRight()).toBe(true)
    expect(table.snapshot()).toMatchObject({ trashed: true, trashedAt: NOW })

    const again = table.sendToTrash(NOW)
    expect(again.isLeft()).toBe(true)
    expect(again.value).toEqual({ code: 'TABLE_ALREADY_TRASHED' })
  })

  it('comes back only from the trash and to a free slug', () => {
    expect(stored().restoreFromTrash({ slugActive: false }).value).toEqual({
      code: 'TABLE_NOT_TRASHED',
    })

    const trashed = stored({ trashed: true, trashedAt: NOW })
    expect(trashed.restoreFromTrash({ slugActive: true }).value).toEqual({
      code: 'TABLE_SLUG_ACTIVE',
    })

    expect(trashed.restoreFromTrash({ slugActive: false }).isRight()).toBe(true)
    expect(trashed.snapshot()).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('is purged only from the trash', () => {
    expect(stored().ensurePurgeable().value).toEqual({
      code: 'TABLE_NOT_IN_TRASH',
    })
    expect(
      stored({ trashed: true, trashedAt: NOW }).ensurePurgeable().isRight(),
    ).toBe(true)
  })
})

describe('Table.blankMethods', () => {
  it('keeps the three scripts with the code blank, not absent', () => {
    expect(Table.blankMethods(SCRIPTS)).toEqual({
      onLoad: { code: '' },
      beforeSave: { code: '' },
      afterSave: { code: '' },
    })
  })

  it('does not touch the methods it read', () => {
    Table.blankMethods(SCRIPTS)

    expect(SCRIPTS.onLoad.code).toBe('load()')
  })
})

/**
 * The provisioning receives the already resolved slug. The table slug becomes the
 * **collection name** (`RowStore`, collection `table.slug`) and each field slug
 * becomes a `_schema` **path**; the callers do not resolve them the same way
 * (`schema-import` reads the field slug from a JSON sent by the operator), so the
 * guard is here.
 */
describe('Table.provisionRefusal', () => {
  it.each(['clientes.secreto', '$where', 'a$b', ''])(
    'refuses the table slug %s before creating the collection',
    (slug) => {
      expect(Table.provisionRefusal({ slug, fields: [] })).toEqual({
        code: 'UNSAFE_TABLE_SLUG',
      })
    },
  )

  it('refuses a table slug that does not pass the canonical format', () => {
    expect(
      Table.provisionRefusal({ slug: 'Clientes VIP', fields: [] }),
    ).toMatchObject({ code: 'INVALID_TABLE_SLUG' })
  })

  it.each(['endereco.rua', '$ne', 'total$'])(
    'refuses the field slug %s before creating the collection',
    (slug) => {
      expect(
        Table.provisionRefusal({ slug: 'clientes', fields: [{ slug }] }),
      ).toEqual({ code: 'UNSAFE_FIELD_SLUG' })
    },
  )

  it('accepts a canonical table slug with safe field slugs', () => {
    expect(
      Table.provisionRefusal({ slug: 'clientes', fields: [{ slug: 'nome' }] }),
    ).toBeNull()
  })
})
