import { FieldRules } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
  TableFields,
} from '@lowcodejs/shared'
import type { Field, GroupConfiguration, Table } from '@lowcodejs/shared'
import type { Document } from 'mongodb'

import { FieldRefs } from '#repositories/shared/field-refs'
import type {
  FieldRefResolver,
  FieldRefResolvers,
} from '#repositories/shared/field-refs'
import type { RefNode, RefSource } from '#repositories/shared/ref-loader'

/** The table by id or by slug, as the response shows it (populated fields). */
export type RowRefTables = {
  readonly byId: (id: string) => Promise<Table | null>
  readonly bySlug: (slug: string) => Promise<Table | null>
}

/**
 * Per-request caches that make the tree linear. Without them each node fetches the
 * table from the database and re-expands the same subtree in every sibling branch,
 * O(branching^depth). With them each table is fetched/compiled once and each
 * `(tableId, depth)` subtree is built once and reused, O(tables x depth).
 */
type RefTreeCaches = {
  table: Map<string, Table | null>
  source: Map<string, RefSource>
  subtree: Map<string, RefNode[]>
  refs: FieldRefResolvers
}

/**
 * The ref tree of a row read: what each field loads from another
 * collection (user, file, the row on the other side of an OWNS_FK), with the
 * relationship subtrees up to `MAX_RELATIONSHIP_DEPTH`. Mechanism of
 * `RowRepository`, which builds it between the read and the `RefLoader`.
 */
export class RowRefTree {
  /**
   * Maximum depth of nested relationship populate. 3 covers multi-hop
   * labels (e.g. `fornecedor.cidade.uf`) without regressing the frontend, which walks
   * the dotted path against the already populated object.
   *
   * The cost does NOT come from depth but from (1) the old `visited` being
   * per-path (the same target re-expanded in thousands of sibling branches) and (2)
   * each node fetching the table from the database. Per-request memoization
   * (`RefTreeCaches`) makes the cost linear and decouples depth from the
   * explosion, so we keep a useful depth.
   */
  static readonly MAX_RELATIONSHIP_DEPTH = 3

  constructor(
    private readonly tables: RowRefTables,
    /** The rows of the target table, as the `RefLoader` reads them. */
    private readonly rows: (table: Table) => Promise<RefSource>,
  ) {}

  /** The fields that carry a ref: those in the `FieldRefs` map and RELATIONSHIP. */
  static relationships(fields: Field[] = []): Field[] {
    // Derived from the total `FieldRefs` map instead of a parallel allow-list:
    // a new type goes in (or not) in one place only. RELATIONSHIP is not in the map
    // (own subtree, built below), so it goes in explicitly.
    return fields.filter(
      (field) =>
        Boolean(field.type) &&
        (field.type === FIELD_TYPE.RELATIONSHIP ||
          FieldRefs.populates(field.type)),
    )
  }

  async build(
    fields?: Field[],
    groups?: GroupConfiguration[],
    depth: number = RowRefTree.MAX_RELATIONSHIP_DEPTH,
    // Ancestor table IDs in the current chain; breaks cycles when the target table
    // already appears in the path. The caller passes the root table ID so that
    // any field pointing back to it is also cut.
    visited?: Set<string>,
  ): Promise<RefNode[]> {
    const caches: RefTreeCaches = {
      table: new Map(),
      source: new Map(),
      subtree: new Map(),
      refs: FieldRefs.resolvers(),
    }

    const ancestors: ReadonlySet<string> = visited ?? new Set<string>()
    return this.tree(fields, groups, depth, caches, ancestors)
  }

  /**
   * The group subfields that carry a ref, with the `campo.subcampo` path.
   * RELATIONSHIP does not exist inside a group: it is always top-level and resolved
   * by links.
   */
  private groupNodes(
    fields: Field[],
    groups: GroupConfiguration[],
    resolve: FieldRefResolver,
  ): RefNode[] {
    const nodes: RefNode[] = []
    for (const { field, groupField } of TableFields.groupSubfields(
      fields,
      groups,
    )) {
      const ref = resolve(groupField.type)
      if (ref) nodes.push({ path: `${field.slug}.${groupField.slug}`, ...ref })
    }
    return nodes
  }

  /**
   * Resolves the target table doc (by id or slug), memoized per request; one
   * fetch per table instead of one per tree node.
   */
  private async resolveTable(
    id: string | undefined,
    slug: string | undefined,
    caches: RefTreeCaches,
  ): Promise<Table | null> {
    let key: string
    if (id) key = `id:${id}`
    else if (slug) key = `slug:${slug}`
    else return null

    const cached = caches.table.get(key)
    if (cached !== undefined) return cached

    let table: Table | null = null
    if (id) table = await this.tables.byId(id)
    else if (slug) table = await this.tables.bySlug(slug)

    caches.table.set(key, table)
    return table
  }

  /** The rows of the target table, memoized per request. */
  private async resolveSource(
    table: Table,
    caches: RefTreeCaches,
  ): Promise<RefSource> {
    const tableId = table._id.toString()

    const cached = caches.source.get(tableId)
    if (cached) return cached

    const source = await this.rows(table)
    caches.source.set(tableId, source)
    return source
  }

  /**
   * Negative projection of the PASSWORD fields of the **target** table.
   *
   * `maskPasswords` is flat over `table.fields` of the **route** table, so
   * the bcrypt hash of a PASSWORD field of the target table came out whole in the
   * populated subdocument. Here it is not even read.
   */
  private passwordProjection(table: Table): Document | null {
    const projection: Document = {}
    for (const field of table.fields ?? []) {
      if (FieldRules.isPasswordField(field)) projection[field.slug] = 0

      // A password subfield of the target's groups: its items came populated
      // with the bcrypt hash (`loadRefs` drops the dotted key on both drivers).
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const groupSlug = field.group?.slug ?? field.slug
      const group = table.groups?.find((item) => item.slug === groupSlug)
      for (const subfield of group?.fields ?? []) {
        if (FieldRules.isPasswordField(subfield))
          projection[`${field.slug}.${subfield.slug}`] = 0
      }
    }
    if (Object.keys(projection).length === 0) return null
    return projection
  }

  private async tree(
    fields: Field[] | undefined,
    groups: GroupConfiguration[] | undefined,
    depth: number,
    caches: RefTreeCaches,
    ancestors: ReadonlySet<string> = new Set(),
  ): Promise<RefNode[]> {
    const populate: RefNode[] = []

    for (const field of RowRefTree.relationships(fields)) {
      const simpleRef = caches.refs.top(field.type)
      if (simpleRef) populate.push({ path: field.slug, ...simpleRef })

      if (field.type !== FIELD_TYPE.RELATIONSHIP) continue

      // A non-materialized field (without relationshipId) has no valid ref to
      // expand here; the real hydration is by links (`RowLinks`). Skip.
      const relationship = field.relationship
      if (!relationship?.relationshipId) continue

      // Only OWNS_FK: the other half of the partition that `RowLinks.hydrate`
      // applies -- OWNS_FK by populate, REVERSE and PIVOT by hydrate, with no
      // intersection. REVERSE and PIVOT declare a transient path, empty on disk
      // (`TableSchemas`): populating there overwrote the hydrate array, or
      // blew up on a target whose store does not have the path yet.
      const role = RelationshipStorage.roleOfField(field)
      if (role !== RELATIONSHIP_STORAGE.OWNS_FK) continue

      const relationshipTable = await this.resolveTable(
        relationship.table?._id?.toString(),
        relationship.table?.slug,
        caches,
      )
      if (!relationshipTable) continue

      const nextTableId = relationshipTable._id.toString()
      const source = await this.resolveSource(relationshipTable, caches)
      const projection = this.passwordProjection(relationshipTable)

      // Cycle: the target table is already in the chain. Populates the field to resolve
      // the immediate label, but without sub-populate.
      if (ancestors.has(nextTableId)) {
        populate.push({
          path: field.slug,
          source,
          ...(projection && { projection }),
        })
        continue
      }

      const nextAncestors = new Set([...ancestors, nextTableId])
      const children = await this.subtree(
        relationshipTable,
        depth,
        caches,
        nextAncestors,
      )

      populate.push({
        path: field.slug,
        source,
        ...(projection && { projection }),
        ...(children.length > 0 && { children }),
      })
    }

    if (groups) {
      populate.push(...this.groupNodes(fields ?? [], groups, caches.refs.group))
    }

    return populate
  }

  /**
   * Subtree of the target relationships, memoized by
   * `(tableId, depth, ancestors)`: the cycle cut depends on the set of
   * ancestors. The recursion ends at `depth <= 1` or a detected cycle.
   */
  private async subtree(
    table: Table,
    depth: number,
    caches: RefTreeCaches,
    ancestors: ReadonlySet<string>,
  ): Promise<RefNode[]> {
    const nextDepth = depth - 1
    const ancestorKey = [...ancestors].sort().join(',')
    const key = `${table._id.toString()}:${nextDepth}:${ancestorKey}`

    const cached = caches.subtree.get(key)
    if (cached) return cached

    let subtree: RefNode[] = []
    if (depth > 1) {
      subtree = await this.tree(
        RowRefTree.relationships(table.fields ?? []),
        table.groups ?? [],
        nextDepth,
        caches,
        ancestors,
      )
    }

    caches.subtree.set(key, subtree)
    return subtree
  }
}
