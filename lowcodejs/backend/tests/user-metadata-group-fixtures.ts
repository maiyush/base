import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  UserMetadataField,
  UserMetadataGroup as UserMetadataGroupRecord,
} from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import type { Document } from 'mongodb'

import type { UserMetadataFieldInput } from '#domain/user-metadata-group/user-metadata-group.entity'
import { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'
import type { UserMetadataGroupMemoryRepository } from '#repositories/user-metadata-group/user-metadata-group.memory.repository'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import { provide } from '#tests/di-fixtures'
import { stores } from '#tests/stores-fixtures'

/** A live group in the memory repository, with the given fields. */
export async function seedMetadataGroup(
  groups: UserMetadataGroupMemoryRepository,
  overrides: {
    readonly name?: string
    readonly slug?: string
    readonly order?: number
    readonly fields?: ReadonlyArray<UserMetadataFieldInput>
  } = {},
): Promise<UserMetadataGroup> {
  const group = UserMetadataGroup.create({
    id: groups.nextId(),
    name: overrides.name ?? 'Dados funcionais',
    slug: overrides.slug ?? 'dados-funcionais',
    order: overrides.order ?? 0,
  })
  for (const field of overrides.fields ?? []) {
    const added = group.addField(field)
    if (added.isLeft()) throw new Error(added.value.code)
  }
  await groups.create(group)
  return group
}

export const TEXT_FIELD = {
  slug: 'departamento',
  name: 'Departamento',
  type: FIELD_TYPE.TEXT_SHORT,
} satisfies UserMetadataFieldInput

/**
 * The rule registry refusing the given rule, or answering that every
 * configured rule fits the type: the use-case asks it before the entity.
 */
export function metadataRuleRegistry(
  inapplicable: string | null = null,
): ServiceMock {
  return provide(FieldValidationRuleRegistryService, {
    firstInapplicable: () => inapplicable,
  })
}

/**
 * The "Dados funcionais" group of the metadata specs, with the "Departamento"
 * field; `overrides` swaps what the case asks.
 */
export async function seedUserMetadataGroup(
  overrides: Document = {},
): Promise<UserMetadataGroupRecord> {
  return stores.userMetadataGroups.create({
    slug: 'dados-funcionais',
    name: 'Dados funcionais',
    description: null,
    order: 0,
    active: true,
    fields: [seedField('departamento', { name: 'Departamento' })],
    ...overrides,
  })
}

function seedField(slug: string, overrides: Document = {}): Document {
  return {
    slug,
    name: slug,
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    dropdown: [],
    category: [],
    widthInForm: 50,
    permissions: { selfEdit: false, visibleInList: false },
    ...overrides,
  }
}

/**
 * The "dados" group of the account specs: a required `cpf` only the MASTER
 * edits, a `telefone` the owner edits on the profile, and a free `departamento`.
 */
export async function seedAccountMetadataGroup(): Promise<UserMetadataGroupRecord> {
  return seedUserMetadataGroup({
    slug: 'dados',
    name: 'Dados',
    fields: [
      seedField('cpf', { format: FIELD_FORMAT.CPF, required: true }),
      seedField('telefone', {
        format: FIELD_FORMAT.PHONE,
        permissions: { selfEdit: true, visibleInList: false },
      }),
      seedField('departamento'),
    ],
  })
}

/** A complete metadata field (short text, optional), with what the case swaps. */
export function makeMetadataField(
  overrides: Partial<UserMetadataField> = {},
): UserMetadataField {
  return {
    slug: 'campo',
    name: 'Campo',
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    dropdown: [],
    category: [],
    widthInForm: 50,
    permissions: { selfEdit: false, visibleInList: false },
    ...overrides,
  }
}

/** An active, empty metadata group, with what the case swaps. */
export function makeMetadataGroup(
  overrides: Partial<UserMetadataGroupRecord> = {},
): UserMetadataGroupRecord {
  return {
    _id: 'group-metadata',
    slug: 'dados',
    name: 'Dados',
    description: null,
    order: 0,
    active: true,
    fields: [],
    trashed: false,
    trashedAt: null,
    createdAt: new Date(0),
    updatedAt: null,
    ...overrides,
  }
}
