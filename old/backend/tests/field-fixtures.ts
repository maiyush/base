import { FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Field,
  FieldValidationSetting,
  GroupConfiguration,
  Table,
} from '@lowcodejs/shared'

import { FieldFactory } from '#database/factories/field.factory'
import type { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import type { DomainEventName } from '#services/domain-events/domain-events.service'
import { seedTable } from '#tests/table-fixtures'

/** The instant every field unit spec runs at. */
export const FIELD_NOW = new Date('2026-10-16T12:00:00Z')

/**
 * A table with `fields` in both memory repositories: the field repository
 * holds the definitions, and the table read loads them from its own copy.
 */
export function seedFieldTable(
  tables: TableMemoryRepository,
  fields: FieldMemoryRepository,
  tableFields: Field[],
  overrides: Partial<Table> = {},
): Table {
  for (const field of tableFields) fields.seed(field)
  for (const group of overrides.groups ?? [])
    for (const field of group.fields) fields.seed(field)
  return seedTable(tables, {
    slug: 'clientes',
    fields: tableFields,
    ...overrides,
  })
}

/** A FIELD_GROUP `slug` of the table, with `fields` inside. */
export function fieldGroup(
  slug: string,
  groupFields: Field[],
): { field: Field; group: GroupConfiguration } {
  return {
    field: FieldFactory.makeField({
      name: 'Itens',
      slug,
      type: FIELD_TYPE.FIELD_GROUP,
      group: { slug },
    }),
    group: { slug, name: 'Itens', fields: groupFields, _schema: {} },
  }
}

/** The domain events a use-case published, in order. */
export class RecordedEvents {
  readonly published: Array<{ name: DomainEventName; payload: unknown }> = []

  async publish(name: DomainEventName, payload: unknown): Promise<void> {
    this.published.push({ name, payload })
  }
}

/**
 * Stand-in for the rule registry where no configured rule applies: the
 * first one comes back as inapplicable, as `firstInapplicable` answers.
 */
export class InapplicableRules {
  firstInapplicable(
    _field: unknown,
    validations: ReadonlyArray<FieldValidationSetting> | null | undefined,
  ): FieldValidationSetting['rule'] | null {
    return validations?.[0]?.rule ?? null
  }
}
