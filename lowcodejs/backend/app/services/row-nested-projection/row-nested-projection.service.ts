import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TableOwnership,
  RowValues,
} from '@lowcodejs/shared'
import type { Field, GroupConfiguration, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ModelCast } from '#repositories/shared/model-cast'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import type { FieldVisibilityContext } from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'

export type NestedProjectionInput = {
  /** The **route** table: it is where the group and relation fields come from. */
  readonly table: {
    readonly fields?: Field[]
    readonly groups?: GroupConfiguration[]
  }
  readonly context: FieldVisibilityContext
  readonly userId?: string | null
  /** TableAccessMiddleware signals, valid only for the route table. */
  readonly isOwner?: boolean
  readonly isAdministrator?: boolean
}

/** Who reads a detail response: the context is always `detail`. */
export type DetailProjectionInput = Omit<NestedProjectionInput, 'context'>

type Document = Record<string, unknown>

/** The fields and groups of a level, and the privilege signals that apply in it. */
type Level = {
  /** Which table the level is: keys the group memo, since group slugs repeat across tables. */
  key: string
  fields: Field[]
  groups: GroupConfiguration[]
  isOwner: boolean
  isAdministrator: boolean
}

/** Per-call memo: each target table is read and evaluated only once. */
type Memo = {
  tables: Map<string, Table | null>
  hidden: Map<string, Set<string>>
  /**
   * Hidden subfields per `<level>:<group>`. The answer depends only on the
   * group, the reader and the level signals, all fixed for the call; without
   * it every row paid a `hiddenSlugs` (user + groups + permissions reads) per
   * FIELD_GROUP field -- 406 rows x 3 groups put a Kanban listing at 13 s.
   */
  groupHidden: Map<string, Set<string>>
  readable: Map<string, boolean>
}

/**
 * Field visibility **below** the row root.
 *
 * `FieldVisibilityService.project` only removes the first-level keys
 * of the route table. Two places were left out:
 *
 * - the item of a FIELD_GROUP, whose fields live in `table.groups[].fields` and
 *   have their own binding;
 * - the related row the populate embeds, which belongs to **another** table, with its
 *   own bindings -- a field hidden in the target table came out whole from inside the
 *   relationship, and the target row in the trash showed up along.
 *
 * The populate tree is cached across users (`RowService.populateCache`),
 * so the rule does not fit in it: it is applied here, in the response, per reader.
 */
@Service()
export default class RowNestedProjectionService {
  /** The same cap as the populate (`RowRefTreeService.MAX_RELATIONSHIP_DEPTH`). */
  private static readonly MAX_DEPTH = 3

  constructor(
    private readonly visibility: FieldVisibilityService,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
  ) {}

  async projectMany<T extends object>(
    rows: T[],
    input: NestedProjectionInput,
  ): Promise<T[]> {
    const memo: Memo = {
      tables: new Map(),
      hidden: new Map(),
      groupHidden: new Map(),
      readable: new Map(),
    }
    const root: Level = {
      // Never a table id: the route table is not looked up by id here.
      key: 'root',
      fields: input.table.fields ?? [],
      groups: input.table.groups ?? [],
      isOwner: input.isOwner === true,
      isAdministrator: input.isAdministrator === true,
    }

    for (const row of rows) {
      await this.walk(
        row,
        root,
        input,
        memo,
        RowNestedProjectionService.MAX_DEPTH,
      )
    }

    return rows
  }

  async project<T extends object>(
    row: T,
    input: NestedProjectionInput,
  ): Promise<T> {
    await this.projectMany([row], input)
    return row
  }

  /**
   * The row as it comes out in a detail response: the first-level fields the
   * reader does not see in the `detail` context leave, and the level below goes through
   * `project`. Whoever writes a field through the form may not necessarily
   * read it, so create, update, trash, reaction and the forum answer by the
   * same rule as `show`. The password mask and computed values (reaction/rating)
   * stay with the caller, before: not every route applies them.
   */
  async projectDetail<T extends object>(
    row: T,
    input: DetailProjectionInput,
  ): Promise<T> {
    const signals = {
      userId: input.userId,
      isOwner: input.isOwner,
      isAdministrator: input.isAdministrator,
    }
    const hidden = await this.visibility.hiddenSlugs({
      fields: input.table.fields ?? [],
      context: 'detail',
      ...signals,
    })

    return this.project(this.visibility.project(row, hidden), {
      table: input.table,
      context: 'detail',
      ...signals,
    })
  }

  /**
   * `<groupFieldSlug>.<subfieldSlug>` of every group subfield of the route
   * table the reader does not see, by the same binding `projectMany` applies
   * to group items. The listing adds them to its hidden set so a hidden
   * subfield stops being a filter or search predicate too: through
   * `meta.total` and the matching rows it was a contains-oracle on the value.
   */
  async hiddenGroupPaths(input: NestedProjectionInput): Promise<Set<string>> {
    const paths = new Set<string>()
    const groups = input.table.groups ?? []

    for (const field of input.table.fields ?? []) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue

      const groupSlug = field.group?.slug ?? field.slug
      const group = groups.find((candidate) => candidate.slug === groupSlug)
      if (!group) continue

      const hidden = await this.visibility.hiddenSlugs({
        fields: group.fields ?? [],
        context: input.context,
        userId: input.userId,
        isOwner: input.isOwner === true,
        isAdministrator: input.isAdministrator === true,
      })
      for (const slug of hidden) paths.add(`${field.slug}.${slug}`)
    }

    return paths
  }

  private async walk(
    doc: object,
    level: Level,
    input: NestedProjectionInput,
    memo: Memo,
    depth: number,
  ): Promise<void> {
    if (depth <= 0) return

    for (const field of level.fields) {
      if (field.type === FIELD_TYPE.FIELD_GROUP) {
        await this.projectGroup(doc, field, level, input, memo)
        continue
      }

      if (field.type === FIELD_TYPE.RELATIONSHIP) {
        await this.projectRelated(doc, field, input, memo, depth)
      }
    }
  }

  /** Removes from the group items the subfields the reader does not see. */
  private async projectGroup(
    doc: object,
    field: Field,
    level: Level,
    input: NestedProjectionInput,
    memo: Memo,
  ): Promise<void> {
    const groupSlug = field.group?.slug ?? field.slug
    const group = level.groups.find((candidate) => candidate.slug === groupSlug)
    if (!group) return

    const key = `${level.key}:${groupSlug}`
    let hidden = memo.groupHidden.get(key)
    if (!hidden) {
      hidden = await this.visibility.hiddenSlugs({
        fields: group.fields ?? [],
        context: input.context,
        userId: input.userId,
        isOwner: level.isOwner,
        isAdministrator: level.isAdministrator,
      })
      memo.groupHidden.set(key, hidden)
    }
    if (hidden.size === 0) return

    for (const item of this.documentsAt(doc, field.slug)) {
      this.visibility.project(item, hidden)
    }
  }

  /**
   * The related row the populate embedded: it leaves if it is in the trash, and what
   * stays loses the fields the reader does not see **in the target table**. Reader
   * without VIEW_ROW on the target table keeps only the `_id` and the label
   * paths the relationship displays (`labelPaths`).
   */
  private async projectRelated(
    doc: object,
    field: Field,
    input: NestedProjectionInput,
    memo: Memo,
    depth: number,
  ): Promise<void> {
    const value: unknown = Reflect.get(doc, field.slug)
    if (value === undefined || value === null) return

    const targetId = field.relationship?.table?._id?.toString()
    if (!targetId) return

    const target = await this.loadTable(targetId, memo)
    if (!target) return

    this.dropTrashed(doc, field.slug, value)

    const related = this.documentsAt(doc, field.slug)
    if (related.length === 0) return

    // The populate crossed into the target table with no access check, so
    // whoever read this row read the whole related row of a table closed to
    // them. The cut is here, per reader, because the populate tree is shared
    // by every reader (`RowService.populateCache`). A reader without VIEW_ROW
    // on the target keeps the reference and the label the relationship is
    // configured to display (public tables and forms pointing to restricted
    // tables show it today), and nothing else of the related row; whoever
    // reads the target keeps everything as before.
    if (!(await this.canRead(target, input, memo))) {
      const paths = this.labelPaths(field)
      for (const item of related)
        await this.keepPaths(item, paths, target, input, memo, depth)
      return
    }

    const hidden = await this.hiddenFor(target, input, memo)
    const nested: Level = {
      key: target._id.toString(),
      fields: target.fields ?? [],
      groups: target.groups ?? [],
      isOwner: this.isOwner(target, input.userId),
      // The admin of the route table is not the admin of the target table.
      isAdministrator: false,
    }

    for (const item of related) {
      this.visibility.project(item, hidden)
      await this.walk(item, nested, input, memo, depth - 1)
    }
  }

  /** VIEW_ROW of the reader on `target`, by the same decision as the route. */
  private async canRead(
    target: Table,
    input: NestedProjectionInput,
    memo: Memo,
  ): Promise<boolean> {
    const key = target._id.toString()
    const cached = memo.readable.get(key)
    if (cached !== undefined) return cached

    const access = await this.permission.ownOnlyFor(
      target,
      input.userId ?? undefined,
      TABLE_PERMISSION.VIEW_ROW,
    )
    const readable = access.isRight()
    memo.readable.set(key, readable)
    return readable
  }

  /**
   * The paths the UI renders as the label of a related row
   * (`resolveRelationshipLabel` in the frontend): the `labelParts` when the
   * label is custom, and `relationship.field.slug`, which is its fallback.
   */
  private labelPaths(field: Field): string[] {
    const relationship = field.relationship
    const paths: string[] = []
    if (relationship?.customLabel)
      for (const part of relationship.labelParts ?? []) paths.push(part.path)
    if (relationship?.field?.slug) paths.push(relationship.field.slug)
    return paths
  }

  /**
   * Leaves in `item` only `_id` and the given dotted paths, after the fields
   * of `table` the reader does not see. A path that goes on through a
   * RELATIONSHIP field is cut the same way in the row of the next table; any
   * other nested value (a group item) keeps only the rest of the path.
   */
  private async keepPaths(
    item: Document,
    paths: string[],
    table: Table | null,
    input: NestedProjectionInput,
    memo: Memo,
    depth: number,
  ): Promise<void> {
    if (table)
      this.visibility.project(item, await this.hiddenFor(table, input, memo))

    const rest = new Map<string, string[]>()
    for (const path of paths) {
      const [head = '', ...tail] = path.split('.')
      const tails = rest.get(head) ?? []
      if (tail.length > 0) tails.push(tail.join('.'))
      rest.set(head, tails)
    }

    for (const key of Object.keys(item)) {
      if (key !== '_id' && !rest.has(key)) Reflect.deleteProperty(item, key)
    }

    for (const [key, tails] of rest) {
      if (tails.length === 0) continue
      const nested = this.documentsAt(item, key)
      if (nested.length === 0) continue

      let nextTable: Table | null = null
      const field = table?.fields?.find((candidate) => candidate.slug === key)
      const nextId = field?.relationship?.table?._id?.toString()
      if (field?.type === FIELD_TYPE.RELATIONSHIP && nextId && depth > 1)
        nextTable = await this.loadTable(nextId, memo)

      for (const doc of nested)
        await this.keepPaths(doc, tails, nextTable, input, memo, depth - 1)
    }
  }

  private dropTrashed(doc: object, slug: string, value: unknown): void {
    const list = RowValues.listOrNull(value)
    if (list) {
      Reflect.set(
        doc,
        slug,
        list.filter((item) => !this.isTrashed(item)),
      )
      return
    }

    if (this.isTrashed(value)) Reflect.set(doc, slug, null)
  }

  private isTrashed(value: unknown): boolean {
    return this.isDocument(value) && value.trashed === true
  }

  private async hiddenFor(
    target: Table,
    input: NestedProjectionInput,
    memo: Memo,
  ): Promise<Set<string>> {
    const key = target._id.toString()
    const cached = memo.hidden.get(key)
    if (cached) return cached

    const hidden = await this.visibility.hiddenSlugs({
      fields: target.fields ?? [],
      context: input.context,
      userId: input.userId,
      isOwner: this.isOwner(target, input.userId),
    })
    memo.hidden.set(key, hidden)
    return hidden
  }

  /** Only the owner of the `owner` field: target table membership does not count here. */
  private isOwner(target: Table, userId?: string | null): boolean {
    if (!userId) return false
    return TableOwnership.ownerId(target) === userId
  }

  private async loadTable(id: string, memo: Memo): Promise<Table | null> {
    if (memo.tables.has(id)) return memo.tables.get(id) ?? null

    // A failed read rejects: a `null` table skips the projection, and the
    // fields the target table hides would go out whole.
    const table = await this.tables.activeDetail(id)

    memo.tables.set(id, table)
    return table
  }

  /** The documents at `slug`: a single object, or the objects of a list. */
  private documentsAt(doc: object, slug: string): Document[] {
    const value: unknown = Reflect.get(doc, slug)
    const list = RowValues.listOrNull(value)
    if (list) {
      return list.filter((item): item is Document => this.isDocument(item))
    }
    if (this.isDocument(value)) return [value]
    return []
  }

  /**
   * A real document, not ObjectId, Date or Buffer -- which are also
   * `object` and carry no field at all.
   */
  private isDocument(value: unknown): value is Document {
    return ModelCast.isPlainObject(value)
  }
}
