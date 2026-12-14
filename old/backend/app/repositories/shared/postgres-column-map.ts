import { FieldRules } from '@lowcodejs/shared'
import {
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
} from '@lowcodejs/shared'
import type { Field, GroupConfiguration } from '@lowcodejs/shared'

import type { FieldKind, FieldSpec } from '#core/define-model'
import { PostgresSql } from '#repositories/shared/postgres'
export type PgColumnType =
  | 'text'
  | 'bigint'
  | 'numeric'
  | 'boolean'
  | 'timestamptz'
  | 'text[]'
  | 'numeric[]'
  | 'boolean[]'
  | 'timestamptz[]'
  | 'jsonb'

export type PgOnDelete = 'CASCADE' | 'SET NULL' | 'RESTRICT'

export type ForeignKeySpec = {
  /** Slug of the target table (its `_id`). */
  table: string
  onDelete: PgOnDelete
  /** 1:1: at most one row points to each target. */
  unique: boolean
}

export type ColumnSpec = {
  name: string
  type: PgColumnType
  /** `text[]` and the like: the list operators (`&&`, `= ANY`). */
  list: boolean
  index: 'btree' | 'gin' | null
  /** UNIQUE parcial (`WHERE "trashedAt" IS NULL`): a validacao IS_UNIQUE. */
  unique: boolean
  foreignKey: ForeignKeySpec | null
  spec: FieldSpec
}

export type GroupShape = {
  /** The path on the row (slug of the FIELD_GROUP field). */
  path: string
  table: string
  columns: ColumnSpec[]
  spec: FieldSpec
}

export type TableShape = {
  table: string
  columns: ColumnSpec[]
  groups: GroupShape[]
}

/** The primary key: the 24-hex of the `ObjectId`, as text. Outside `columns` — it is created with the table. */
export const ID_COLUMN: ColumnSpec = {
  name: '_id',
  type: 'text',
  list: false,
  index: null,
  unique: false,
  foreignKey: null,
  spec: { kind: 'objectId' },
}

/** The fields every table (and every group child) has, outside the `FieldSpec`: timestamps. */
export const TIMESTAMP_COLUMNS: ReadonlyArray<ColumnSpec> = [
  {
    name: 'createdAt',
    type: 'timestamptz',
    list: false,
    index: 'btree',
    unique: false,
    foreignKey: null,
    spec: { kind: 'date' },
  },
  {
    name: 'updatedAt',
    type: 'timestamptz',
    list: false,
    index: null,
    unique: false,
    foreignKey: null,
    spec: { kind: 'date' },
  },
]

/**
 * The natives of the root table: timestamps and the trash. Every listing filters by
 * `trashedAt`, and the partial UNIQUE of the IS_UNIQUE validation references it — that is
 * why it is born with the table, before any field. A group item has no
 * trash (Mongo did not store it on the subdocument either).
 */
export const NATIVE_COLUMNS: ReadonlyArray<ColumnSpec> = [
  ...TIMESTAMP_COLUMNS,
  {
    name: 'trashedAt',
    type: 'timestamptz',
    list: false,
    index: 'btree',
    unique: false,
    foreignKey: null,
    spec: { kind: 'date', default: null },
  },
]

const NATIVE_NAMES = new Set(NATIVE_COLUMNS.map((column) => column.name))

const TIMESTAMP_NAMES = new Set(TIMESTAMP_COLUMNS.map((column) => column.name))

/** Columns that get an index for being the filter of every listing. */
const ALWAYS_INDEXED = new Set(['trashedAt', 'sharedRowSlug', 'creator'])

const SCALAR_TYPE: Record<
  Exclude<FieldKind, 'array' | 'subdocument'>,
  PgColumnType
> = {
  string: 'text',
  number: 'numeric',
  boolean: 'boolean',
  date: 'timestamptz',
  objectId: 'text',
  object: 'jsonb',
  mixed: 'jsonb',
}

const LIST_TYPE: Partial<Record<FieldKind, PgColumnType>> = {
  string: 'text[]',
  objectId: 'text[]',
  number: 'numeric[]',
  boolean: 'boolean[]',
  date: 'timestamptz[]',
}

const ON_DELETE: Record<string, PgOnDelete> = {
  [RELATIONSHIP_ON_DELETE.CASCADE]: 'CASCADE',
  [RELATIONSHIP_ON_DELETE.SET_NULL]: 'SET NULL',
  [RELATIONSHIP_ON_DELETE.RESTRICT]: 'RESTRICT',
}

/**
 * From `FieldSpec` (the shape the `RowStore` already has) + `Field` (format,
 * filter, validation, relationship) to the **relational** shape of the table:
 * one typed column per field, a child table per group, a foreign key per
 * 1:1/1:N relationship. Pure: it does not touch the database, and it is tested without it.
 *
 * The column has the **same name as the path** (`"createdAt"`, `"ordem-kanban"`),
 * so the query translator does not need a rename table.
 *
 * A concrete service, without a contract: it does no I/O (`solid.md`, "Quando criar
 * contrato").
 */
export class PostgresColumnMap {
  /** `text` refined by format: INTEGER and DECIMAL become real numerics. */
  private scalarType(spec: FieldSpec, field: Field | undefined): PgColumnType {
    if (spec.kind === 'string' && field?.type === FIELD_TYPE.TEXT_SHORT) {
      if (field.format === FIELD_FORMAT.INTEGER) return 'bigint'
      if (field.format === FIELD_FORMAT.DECIMAL) return 'numeric'
    }
    if (spec.kind === 'array' || spec.kind === 'subdocument') return 'jsonb'
    return SCALAR_TYPE[spec.kind]
  }

  private foreignKeyOf(field: Field | undefined): ForeignKeySpec | null {
    if (!field || field.type !== FIELD_TYPE.RELATIONSHIP) return null
    if (RelationshipStorage.roleOfField(field) !== RELATIONSHIP_STORAGE.OWNS_FK)
      return null
    const config = field.relationship
    const table = config?.table?.slug
    if (!table) return null
    return {
      table,
      onDelete: ON_DELETE[config?.onDelete ?? ''] ?? 'SET NULL',
      unique: FieldRules.isOneToOneOwner(field),
    }
  }

  private columnOf(
    name: string,
    spec: FieldSpec,
    field: Field | undefined,
    options: { inGroup?: boolean } = {},
  ): ColumnSpec {
    const foreignKey = this.foreignKeyOf(field)

    if (spec.kind === 'array') {
      const type = LIST_TYPE[spec.of?.kind ?? 'mixed'] ?? 'jsonb'
      let index: ColumnSpec['index'] = null
      if (field?.showInFilter && type !== 'jsonb') index = 'gin'
      return {
        name,
        type,
        list: type !== 'jsonb',
        index,
        unique: false,
        foreignKey: null,
        spec,
      }
    }

    const type = this.scalarType(spec, field)
    let index: ColumnSpec['index'] = null
    if (
      type !== 'jsonb' &&
      (field?.showInFilter || ALWAYS_INDEXED.has(name) || foreignKey)
    )
      index = 'btree'

    // IS_UNIQUE only applies at the root: validation (`field-validation`) only runs
    // over `table.fields`, and the child table has no `trashedAt` for the
    // partial index to reference — the `CREATE INDEX` blew up on every `open()`.
    const unique =
      !options.inGroup &&
      FieldRules.hasValidation(field, FIELD_VALIDATION.IS_UNIQUE) &&
      !field?.multiple

    return {
      name,
      type,
      list: false,
      index,
      unique,
      foreignKey,
      spec,
    }
  }

  private fieldBySlug(fields: Field[] | undefined): Map<string, Field> {
    const map = new Map<string, Field>()
    for (const field of fields ?? []) map.set(field.slug, field)
    return map
  }

  /**
   * The relational shape of the table. `fields` is the `RowStore` shape (natives +
   * `_schema`); `table.fields`/`table.groups` refine type, index and key.
   */
  tableShape(input: {
    slug: string
    fields: Record<string, FieldSpec>
    tableFields?: Field[]
    groups?: GroupConfiguration[]
  }): TableShape {
    const byRoot = this.fieldBySlug(input.tableFields)
    const columns: ColumnSpec[] = [...NATIVE_COLUMNS]
    const groups: GroupShape[] = []

    for (const [name, spec] of Object.entries(input.fields)) {
      if (name === '_id' || NATIVE_NAMES.has(name)) continue

      if (spec.kind === 'array' && spec.of?.kind === 'subdocument') {
        const group = input.groups?.find((candidate) => candidate.slug === name)
        const byGroup = this.fieldBySlug(group?.fields)
        const inner: ColumnSpec[] = [...TIMESTAMP_COLUMNS]
        for (const [innerName, innerSpec] of Object.entries(
          spec.of.fields ?? {},
        )) {
          if (innerName === '_id' || TIMESTAMP_NAMES.has(innerName)) continue
          // A group inside a group does not exist in the low-code; if it ever does,
          // it becomes jsonb here instead of a third table.
          inner.push(
            this.columnOf(innerName, innerSpec, byGroup.get(innerName), {
              inGroup: true,
            }),
          )
        }
        groups.push({
          path: name,
          table: PostgresSql.groupTableName(input.slug, name),
          columns: inner,
          spec,
        })
        continue
      }

      columns.push(this.columnOf(name, spec, byRoot.get(name)))
    }

    return { table: input.slug, columns, groups }
  }

  /** The column of a path, or `undefined` for a path the shape does not have. */
  columnAt(
    shape: TableShape,
    path: string,
  ): { column: ColumnSpec; group: GroupShape | null } | undefined {
    const [head, ...rest] = path.split('.')
    if (rest.length === 0) {
      if (head === '_id') return { column: ID_COLUMN, group: null }
      const column = shape.columns.find((candidate) => candidate.name === head)
      if (!column) return undefined
      return { column, group: null }
    }
    const group = shape.groups.find((candidate) => candidate.path === head)
    if (!group || rest.length !== 1) return undefined
    if (rest[0] === '_id') return { column: ID_COLUMN, group }
    const column = group.columns.find((candidate) => candidate.name === rest[0])
    if (!column) return undefined
    return { column, group }
  }
}
