import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
  TABLE_TYPE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { Field as FieldRecord } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import type { FieldLockedEdit } from './field.entity'
import { Field } from './field.entity'

const NOW = new Date('2026-10-16T12:00:00.000Z')

const HIDDEN = FieldPresets.permissions(false, false, false)
const VISIBLE = FieldPresets.permissions(true, true, true)
const LIST_ONLY = FieldPresets.permissions(true, false, false)

function stored(overrides: Partial<FieldRecord> = {}): Field {
  return Field.restore(
    FieldFactory.makeField({
      _id: 'field-1',
      name: 'Status',
      slug: 'status',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      showInFilter: true,
      permissions: LIST_ONLY,
      ...overrides,
    }),
  )
}

/** The body of a PUT that changes nothing of the stored `stored()` field. */
function sameAs(field: Field): FieldLockedEdit {
  const props = field.snapshot()
  return {
    name: props.name,
    type: props.type,
    required: props.required,
    multiple: props.multiple,
    format: props.format,
    defaultValue: props.defaultValue,
  }
}

describe('Field opening rules', () => {
  it('keeps relationship, group, reaction and evaluation out of a group', () => {
    expect(Field.allowedInGroup(FIELD_TYPE.TEXT_SHORT)).toBe(true)
    expect(Field.allowedInGroup(FIELD_TYPE.DROPDOWN)).toBe(true)
    expect(Field.allowedInGroup(FIELD_TYPE.RELATIONSHIP)).toBe(false)
    expect(Field.allowedInGroup(FIELD_TYPE.FIELD_GROUP)).toBe(false)
    expect(Field.allowedInGroup(FIELD_TYPE.REACTION)).toBe(false)
    expect(Field.allowedInGroup(FIELD_TYPE.EVALUATION)).toBe(false)
  })

  it('finds a repeated label without case nor surrounding space', () => {
    expect(
      Field.hasDuplicateLabels([{ label: 'Alta' }, { label: ' alta ' }]),
    ).toBe(true)
    expect(
      Field.hasDuplicateLabels([{ label: 'Alta' }, { label: 'Baixa' }]),
    ).toBe(false)
    expect(Field.hasDuplicateLabels(null)).toBe(false)
  })

  it('stores the default in the shape of the type', () => {
    expect(Field.storedDefault(FIELD_TYPE.DROPDOWN, 'a')).toEqual(['a'])
    expect(Field.storedDefault(FIELD_TYPE.DROPDOWN, [])).toBeNull()
    expect(Field.storedDefault(FIELD_TYPE.TEXT_SHORT, ['x', 'y'])).toBe('x')
    expect(Field.storedDefault(FIELD_TYPE.TEXT_SHORT, '')).toBeNull()
    expect(Field.storedDefault(FIELD_TYPE.FILE, 'x')).toBeNull()
    expect(Field.storedDefault(FIELD_TYPE.DATE, undefined)).toBeNull()
  })

  it('opens a field without permissions as public everywhere', () => {
    const everywhere = FieldPresets.permissions(true, true, true)
    expect(Field.openingPermissions(undefined)).toEqual(everywhere)
    expect(Field.openingPermissions(null)).toEqual(everywhere)
    const hidden = FieldPresets.permissions(false, true, false)
    expect(Field.openingPermissions(hidden)).toBe(hidden)
  })

  it('stores the group of the body as a reference', () => {
    expect(Field.groupRef('itens')).toEqual({ slug: 'itens' })
    expect(Field.groupRef({ slug: 'itens', _id: 'g1' })).toEqual({
      slug: 'itens',
      _id: 'g1',
    })
    expect(Field.groupRef({ slug: 'itens', _id: null })).toEqual({
      slug: 'itens',
    })
    expect(Field.groupRef(undefined)).toBeNull()
  })
})

describe('Field.sendToTrash', () => {
  it('turns the views off and keeps what it turned off', () => {
    const field = stored()

    const trashed = field.sendToTrash(NOW)

    expect(trashed.isRight()).toBe(true)
    expect(field.changes()).toEqual({
      permissions: HIDDEN,
      showInFilter: false,
      required: false,
      trashed: true,
      trashedAt: NOW,
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: true,
        required: true,
      },
    })
    expect(field.snapshot()).toMatchObject({ trashed: true, trashedAt: NOW })
  })

  it.each([
    [{ native: true, locked: true }, 'FIELD_NATIVE'],
    [{ locked: true }, 'FIELD_LOCKED'],
    [{ trashed: true, trashedAt: NOW }, 'FIELD_ALREADY_TRASHED'],
  ] as const)('refuses %o with %s, writing nothing', (overrides, code) => {
    const field = stored(overrides)

    const trashed = field.sendToTrash(NOW)

    expect(trashed.isLeft() && trashed.value).toEqual({ code })
    expect(field.changes()).toEqual({})
  })
})

describe('Field.restoreFromTrash', () => {
  it('gives back what the trash kept', () => {
    const field = stored({
      trashed: true,
      trashedAt: NOW,
      permissions: HIDDEN,
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: false,
        required: true,
      },
    })

    expect(field.restoreFromTrash().isRight()).toBe(true)
    expect(field.changes()).toEqual({
      permissions: LIST_ONLY,
      showInFilter: false,
      required: true,
      trashed: false,
      trashedAt: null,
      trashedConfig: null,
    })
  })

  it('returns a field trashed before the snapshot visible everywhere', () => {
    const field = stored({ trashed: true, trashedAt: NOW, trashedConfig: null })

    field.restoreFromTrash()

    expect(field.snapshot()).toMatchObject({
      permissions: VISIBLE,
      showInFilter: true,
      required: false,
      trashed: false,
    })
  })

  it('refuses a field out of the trash', () => {
    const restored = stored().restoreFromTrash()

    expect(restored.isLeft() && restored.value).toEqual({
      code: 'FIELD_NOT_TRASHED',
    })
  })
})

describe('Field.ensurePurgeable', () => {
  it('takes a trashed field', () => {
    expect(stored({ trashed: true }).ensurePurgeable().isRight()).toBe(true)
  })

  it.each([
    [{}, 'FIELD_NOT_TRASHED'],
    [{ trashed: true, native: true, locked: true }, 'FIELD_NATIVE'],
    [{ trashed: true, locked: true }, 'FIELD_LOCKED'],
  ] as const)('refuses %o with %s', (overrides, code) => {
    const purgeable = stored(overrides).ensurePurgeable()

    expect(purgeable.isLeft() && purgeable.value).toEqual({ code })
  })
})

describe('Field.editNative', () => {
  it('writes visibility, widths and help, and the label only when sent', () => {
    const field = stored({ native: true, locked: true })

    const edited = field.editNative({
      showInFilter: false,
      permissions: VISIBLE,
      widthInList: 20,
      tip: 'Ajuda',
    })

    expect(edited.isRight()).toBe(true)
    expect(field.changes()).toEqual({
      showInFilter: false,
      permissions: VISIBLE,
      widthInList: 20,
      tip: 'Ajuda',
    })
  })

  it('writes the label and the parent list flags of a group field', () => {
    const field = stored({ native: true })
    const label = { list: 'Situação', filter: null, form: null, detail: null }

    field.editNative(
      { label },
      { showInParentList: true, visibleInParentList: true },
    )

    expect(field.changes()).toEqual({
      label,
      showInParentList: true,
      visibleInParentList: true,
    })
  })

  it('refuses the trash', () => {
    const field = stored({ native: true })

    const edited = field.editNative({ trashed: true })

    expect(edited.isLeft() && edited.value).toEqual({ code: 'FIELD_NATIVE' })
    expect(field.changes()).toEqual({})
  })
})

describe('Field.authorizeEdit', () => {
  const ROOT = { compareSlug: true, compareGroup: true }

  it('takes anything on an unlocked field', () => {
    const field = stored()

    const authorized = field.authorizeEdit(
      { ...sameAs(field), name: 'Outro' },
      ROOT,
    )

    expect(authorized.isRight()).toBe(true)
  })

  it('takes visibility and widths on a locked field', () => {
    const field = stored({ locked: true })

    expect(field.authorizeEdit(sameAs(field), ROOT).isRight()).toBe(true)
    // A missing key means "not touched", as the toggles send it.
    expect(
      field
        .authorizeEdit({ ...sameAs(field), defaultValue: '' }, ROOT)
        .isRight(),
    ).toBe(true)
  })

  it.each([
    ['the name', { name: 'Outro' }],
    ['the type', { type: FIELD_TYPE.DATE }],
    ['the trash', { trashed: true }],
    ['required', { required: false }],
    ['an explicit unlock', { locked: false }],
    ['the default', { defaultValue: 'x' }],
    ['the options', { dropdown: [{ id: 'nova' }] }],
    ['the slug of the real route', { tableSlug: 'clientes', slug: 'outro' }],
    ['the group', { group: 'itens' }],
  ] as const)('refuses %s with FIELD_LOCKED', (_what, change) => {
    const field = stored({ locked: true })

    const authorized = field.authorizeEdit(
      { ...sameAs(field), ...change },
      ROOT,
    )

    expect(authorized.isLeft() && authorized.value).toEqual({
      code: 'FIELD_LOCKED',
    })
  })

  it('compares neither slug nor group for a group field', () => {
    const field = stored({ locked: true })

    const authorized = field.authorizeEdit(
      { ...sameAs(field), tableSlug: 'clientes', slug: 'outro', group: 'x' },
      { compareSlug: false, compareGroup: false },
    )

    expect(authorized.isRight()).toBe(true)
  })

  it('reads the slug of the body only through the real route', () => {
    const field = stored({ locked: true })

    const authorized = field.authorizeEdit(
      { ...sameAs(field), slug: 'clientes' },
      ROOT,
    )

    expect(authorized.isRight()).toBe(true)
  })
})

describe('Field.edit', () => {
  it('writes the configuration, the default by type, the slug and the group', () => {
    const field = stored()

    field.edit(
      {
        config: { name: 'Prioridade', type: FIELD_TYPE.DROPDOWN, tip: null },
        type: FIELD_TYPE.DROPDOWN,
        slug: 'prioridade',
        defaultValue: 'alta',
      },
      NOW,
    )

    expect(field.changes()).toEqual({
      name: 'Prioridade',
      type: FIELD_TYPE.DROPDOWN,
      tip: null,
      defaultValue: ['alta'],
      slug: 'prioridade',
      group: null,
    })
  })

  it('trashing turns the views off and keeps the configuration of before', () => {
    const field = stored()

    field.edit(
      {
        config: { showInFilter: true, trashed: true },
        type: FIELD_TYPE.TEXT_SHORT,
        slug: 'status',
        trashed: true,
      },
      NOW,
    )

    expect(field.changes()).toMatchObject({
      trashed: true,
      required: false,
      showInFilter: false,
      permissions: HIDDEN,
      trashedAt: NOW,
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: true,
        required: true,
      },
    })
  })

  it('keeps the first trash date and snapshot on a second send', () => {
    const first = new Date('2026-10-01T00:00:00.000Z')
    const field = stored({ trashed: true, trashedAt: first })

    field.edit(
      {
        config: {},
        type: FIELD_TYPE.TEXT_SHORT,
        slug: 'status',
        trashed: true,
      },
      NOW,
    )

    expect(field.changes()).toMatchObject({ trashedAt: first })
    expect(field.changes()).not.toHaveProperty('trashedConfig')
  })

  it('binds the relationship to the definition the field already has', () => {
    const field = stored({
      relationship: {
        table: { _id: 't1', slug: 'clientes' },
        field: { _id: 'f1', slug: 'nome' },
        order: 'asc',
        relationshipId: 'def-1',
        side: RELATIONSHIP_SIDE.SOURCE,
      },
    })

    expect(
      field.boundRelationship({
        relationshipId: 'def-of-another',
        side: RELATIONSHIP_SIDE.TARGET,
        visible: false,
      }),
    ).toEqual({
      visible: false,
      relationshipId: 'def-1',
      side: RELATIONSHIP_SIDE.SOURCE,
    })
    expect(field.boundRelationship(null)).toBeNull()
  })

  it('shows the column in the parent list only on the off→on turn', () => {
    expect(
      stored({ showInParentList: false }).visibleInParentListAfter({
        showInParentList: true,
      }),
    ).toBe(true)
    expect(
      stored({ showInParentList: true }).visibleInParentListAfter({
        showInParentList: true,
        visibleInParentList: false,
      }),
    ).toBe(false)
  })
})

describe('Field categories', () => {
  const tree = [
    { id: 'hw', label: 'Hardware', children: [] },
    { id: 'sw', label: 'Software', children: [] },
  ]

  it('the field edit keeps the stored folder permissions', () => {
    const board = { kind: PERMISSION_TARGET.GROUP, group: 'diretoria' }
    const field = stored({
      type: FIELD_TYPE.CATEGORY,
      category: [
        {
          id: 'hw',
          label: 'Hardware',
          children: [],
          permissions: { VIEW_ROW: board },
        },
      ],
    })

    expect(
      field.boundCategory([
        { id: 'hw', label: 'HW', children: [], permissions: {} },
      ]),
    ).toEqual([
      { id: 'hw', label: 'HW', children: [], permissions: { VIEW_ROW: board } },
    ])
    expect(field.boundCategory(null)).toBeNull()
  })

  it('adds a node at the root and under a parent', () => {
    const field = stored({ type: FIELD_TYPE.CATEGORY, category: tree })
    const node = { id: 'mouse', label: 'Mouse', children: [] }

    expect(field.addCategory(node, 'hw').isRight()).toBe(true)
    expect(field.snapshot().category[0]?.children).toEqual([node])

    const root = { id: 'net', label: 'Rede', children: [] }
    field.addCategory(root, null)
    expect(field.snapshot().category.map((item) => item.id)).toEqual([
      'hw',
      'sw',
      'net',
    ])
  })

  it.each([
    [
      'a field of another type',
      { type: FIELD_TYPE.TEXT_SHORT },
      null,
      'FIELD_NOT_CATEGORY',
    ],
    [
      'a locked field',
      { type: FIELD_TYPE.CATEGORY, locked: true },
      null,
      'FIELD_LOCKED',
    ],
    [
      'a repeated sibling',
      { type: FIELD_TYPE.CATEGORY },
      null,
      'CATEGORY_LABEL_TAKEN',
    ],
    [
      'a missing parent',
      { type: FIELD_TYPE.CATEGORY },
      'nope',
      'CATEGORY_PARENT_NOT_FOUND',
    ],
  ] as const)('refuses %s', (_what, overrides, parentId, code) => {
    const field = stored({ category: tree, ...overrides })

    const added = field.addCategory(
      { id: 'new', label: ' hardware ', children: [] },
      parentId,
    )

    expect(added.isLeft() && added.value).toEqual({ code })
  })

  it('removes a node and its descendants', () => {
    const field = stored({
      type: FIELD_TYPE.CATEGORY,
      category: [
        {
          id: 'hw',
          label: 'Hardware',
          children: [{ id: 'mouse', label: 'Mouse', children: [] }],
        },
      ],
    })

    const removed = field.removeCategory('hw')

    expect(removed.isRight() && removed.value).toEqual(['hw', 'mouse'])
    expect(field.changes()).toEqual({ category: [] })
  })

  it('refuses a node that is not there, or a field of another type', () => {
    const missing = stored({ type: FIELD_TYPE.CATEGORY, category: tree })
    const other = stored()

    const left = missing.removeCategory('nope')
    const wrong = other.removeCategory('hw')

    expect(left.isLeft() && left.value).toEqual({ code: 'CATEGORY_NOT_FOUND' })
    expect(wrong.isLeft() && wrong.value).toEqual({
      code: 'FIELD_NOT_CATEGORY',
    })
  })
})

describe('Field dropdown options', () => {
  function dropdown(overrides: Partial<FieldRecord> = {}): Field {
    return stored({
      type: FIELD_TYPE.DROPDOWN,
      allowCustomDropdownOptions: true,
      dropdown: [{ id: 'a', label: 'Alta', color: null }],
      ...overrides,
    })
  }

  it('takes a custom option on an unlocked DROPDOWN that allows it', () => {
    expect(dropdown().acceptCustomOption().isRight()).toBe(true)
  })

  it.each([
    [{ type: FIELD_TYPE.TEXT_SHORT }, 'FIELD_NOT_DROPDOWN'],
    [{ locked: true }, 'FIELD_LOCKED'],
    [{ allowCustomDropdownOptions: false }, 'CUSTOM_OPTIONS_DISABLED'],
  ] as const)('refuses %o with %s', (overrides, code) => {
    const accepted = dropdown(overrides).acceptCustomOption()

    expect(accepted.isLeft() && accepted.value).toEqual({ code })
  })

  it('adds the option at the end', () => {
    const field = dropdown()
    const option = { id: 'b', label: 'Baixa', color: null }

    expect(field.addDropdownOption(option).isRight()).toBe(true)
    expect(field.snapshot().dropdown.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('refuses a taken id or label', () => {
    const byId = dropdown().addDropdownOption({ id: 'a', label: 'Outra' })
    const byLabel = dropdown().addDropdownOption({ id: 'b', label: ' alta' })

    expect(byId.isLeft() && byId.value).toEqual({ code: 'OPTION_ID_TAKEN' })
    expect(byLabel.isLeft() && byLabel.value).toEqual({
      code: 'OPTION_LABEL_TAKEN',
    })
  })
})

describe('Field.materializeInput', () => {
  it('falls back to SET_NULL and a single, hidden mirror without config', () => {
    const field = stored({ type: FIELD_TYPE.RELATIONSHIP, relationship: null })

    expect(field.materializeInput()).toEqual({
      onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      mirrorMultiple: false,
      mirrorVisible: false,
      mirrorLabel: undefined,
    })
  })

  it('reads the stored delete rule and mirror', () => {
    const field = stored({
      type: FIELD_TYPE.RELATIONSHIP,
      relationship: {
        table: { _id: 't1', slug: 'clientes' },
        field: { _id: 'f1', slug: 'nome' },
        order: 'asc',
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        mirror: { multiple: true, visible: true, label: 'Pedidos' },
      },
    })

    expect(field.materializeInput()).toEqual({
      onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      mirrorMultiple: true,
      mirrorVisible: true,
      mirrorLabel: 'Pedidos',
    })
  })
})

describe('Field.restore', () => {
  it('keeps the stored props, with no pending write', () => {
    const field = stored({ permissions: { ...VISIBLE } })

    expect(field.id).toBe('field-1')
    expect(field.native).toBe(false)
    expect(field.changes()).toEqual({})
    expect(field.snapshot().permissions?.list.kind).toBe(
      PERMISSION_TARGET.PUBLIC,
    )
  })
})

describe('Field slug and relationship target rules', () => {
  const siblings = [
    { _id: 'a', slug: 'nome', trashed: false },
    { _id: 'b', slug: 'antigo', trashed: true },
  ]

  it('a new field claims a free slug', () => {
    expect(Field.claimSlug('email', siblings).value).toBe('email')
  })

  it('a new field finds the slug held by an active or a trashed sibling', () => {
    expect(Field.claimSlug('nome', siblings).value).toEqual({
      code: 'FIELD_SLUG_TAKEN',
    })
    expect(Field.claimSlug('antigo', siblings).value).toEqual({
      code: 'FIELD_SLUG_IN_TRASH',
    })
  })

  it.each(['__proto__', 'constructor', 'prototype', '_id', '$set', 'a.b'])(
    'refuses the reserved slug %s (backend.md §5.7 item 1)',
    (slug) => {
      expect(Field.claimSlug(slug, siblings).value).toEqual({
        code: 'FIELD_SLUG_RESERVED',
      })
      expect(Field.renameSlug(slug, siblings, 'a').value).toEqual({
        code: 'FIELD_SLUG_RESERVED',
      })
    },
  )

  it('an edited field keeps its own slug', () => {
    expect(Field.renameSlug('nome', siblings, 'a').value).toBe('nome')
    expect(Field.renameSlug('antigo', siblings, 'b').value).toBe('antigo')
    expect(Field.renameSlug('nome', siblings, 'c').value).toEqual({
      code: 'FIELD_SLUG_TAKEN',
    })
  })

  it('an edited field does not take the slug of a trashed sibling', () => {
    expect(Field.renameSlug('antigo', siblings, 'a').value).toEqual({
      code: 'FIELD_SLUG_IN_TRASH',
    })
  })

  it('a relationship never points at a field-group structure table', () => {
    expect(
      Field.acceptRelationshipTarget(TABLE_TYPE.FIELD_GROUP).value,
    ).toEqual({ code: 'RELATIONSHIP_NESTED' })
    expect(Field.acceptRelationshipTarget(TABLE_TYPE.TABLE).isRight()).toBe(
      true,
    )
  })

  it('a relationship stays at the top level, never inside a group', () => {
    expect(
      Field.acceptGroupPlacement(FIELD_TYPE.RELATIONSHIP, { slug: 'items' })
        .value,
    ).toEqual({ code: 'RELATIONSHIP_IN_FIELD_GROUP' })
    expect(
      Field.acceptGroupPlacement(FIELD_TYPE.RELATIONSHIP, null).isRight(),
    ).toBe(true)
    expect(
      Field.acceptGroupPlacement(FIELD_TYPE.TEXT_SHORT, {
        slug: 'items',
      }).isRight(),
    ).toBe(true)
  })
})
