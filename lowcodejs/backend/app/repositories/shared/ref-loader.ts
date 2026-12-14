import { ObjectId, type Document, type WithId } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'
import { ObjectIds } from '#repositories/shared/object-id'
import type { RowCollection } from '#repositories/shared/row-collection'

/**
 * The collection on the other side, by what the populate uses from it: `find` and the
 * definition (defaults and virtuals). Structural on purpose — the
 * `ScopedCollection` of a system model and the `RowCollection` of a
 * low-code table (on any driver) fit without an adapter.
 */
export type RefSource = Pick<RowCollection, 'find' | 'definition'>

type Setter = (value: unknown) => void

/**
 * The ref tree of a low-code table — what `row-ref-tree`
 * built as `PopulateOptions[]`. Each node is a path, the collection on the
 * other side (already scoped as appropriate: `unscoped()` for a ref of another
 * plan) and the children to load inside the loaded document.
 */
export type RefNode = {
  path: string
  source: RefSource
  projection?: Document
  children?: RefNode[]
}

/** The refs of a document loaded by query, instead of populate. */
export class RefLoader {
  private static castId(id: string): ObjectId | string {
    if (ObjectIds.isObjectId(id)) return new ObjectId(id)
    return id
  }

  /** Every `(valor, setter)` at `path`, descending into lists along the way. */
  private static slots(
    target: unknown,
    segments: string[],
    out: Array<[unknown, Setter]>,
  ): void {
    if (Array.isArray(target)) {
      for (const item of target) RefLoader.slots(item, segments, out)
      return
    }
    if (typeof target !== 'object' || target === null) return

    const [head, ...rest] = segments
    if (head === undefined) return
    // The slot belongs to the document itself: the setter writes into it, not into a copy.
    const current: unknown = Reflect.get(target, head)
    if (rest.length === 0) {
      out.push([
        current,
        (value): void => {
          Reflect.set(target, head, value)
        },
      ])
      return
    }
    RefLoader.slots(current, rest, out)
  }

  /**
   * Each slot at `path` of all documents: the value, the slot setter and its
   * items (a single value becomes one item, a list becomes its own).
   */
  private static itemsAt(
    docs: Document[],
    path: string,
  ): Array<[unknown, Setter, unknown[]]> {
    const found: Array<[unknown, Setter]> = []
    for (const doc of docs) RefLoader.slots(doc, path.split('.'), found)
    return found.map(([value, set]) => {
      let items: unknown[] = [value]
      if (Array.isArray(value)) items = value
      return [value, set, items]
    })
  }

  /** Removes `key` from a subdocument or from each one of a list. */
  private static excludeNested(value: unknown, key: string): void {
    let items: unknown[] = [value]
    if (Array.isArray(value)) items = value
    for (const item of items) {
      if (typeof item === 'object' && item !== null)
        Reflect.deleteProperty(item, key)
    }
  }

  /**
   * The `populate`, without Mongoose: collects the ids at a path of the documents
   * (value or list, crossing subdocument lists — `members.user`),
   * runs **one** `$in` query on the collection on the other side and puts the document
   * in place of the id. A ref without a document becomes `null`.
   *
   * It is not `$lookup` on purpose: the collection on the other side goes through its
   * own `ScopedCollection` — with the environment filter, or without it when the
   * ref is from another plan (`unscoped()`) —, and may be in **another database**
   * (`creator` of a row points to `users`, in the system one).
   */
  static async loadRefs(
    docs: Document[],
    path: string,
    source: RefSource,
    projection?: Document,
  ): Promise<void> {
    const found = RefLoader.itemsAt(docs, path)

    const ids = new Set<string>()
    for (const [, , items] of found) {
      for (const item of items) {
        const id = ObjectIds.idOfOrNull(item)
        if (id) ids.add(id)
      }
    }
    if (ids.size === 0) return

    // A dotted key of an exclusion (`grupo.subcampo: 0`) is applied after the
    // read: the Postgres driver projects whole columns and groups, and would
    // drop the whole group. The database only gets the top-level keys.
    const nestedExclusions: Array<[string, string]> = []
    let databaseProjection = projection
    if (projection && !Object.values(projection).some(Boolean)) {
      databaseProjection = {}
      for (const [key, value] of Object.entries<unknown>(projection)) {
        const dot = key.indexOf('.')
        if (dot > 0)
          nestedExclusions.push([key.slice(0, dot), key.slice(dot + 1)])
        else databaseProjection[key] = value
      }
    }

    let options: Document | undefined = undefined
    if (databaseProjection && Object.keys(databaseProjection).length > 0)
      options = { projection: databaseProjection }
    const refs = await source
      .find(
        // An id that is not a 24-char hex (junk stored before the write refused it)
        // goes as text and matches nothing — before, `new ObjectId` threw BSONError
        // and brought the whole listing down over one malformed document. A ref to a model
        // with `idKind: 'string'` does not exist today; if it ever does, the cast has
        // to look at the `idKind` of the definition on the other side.
        { _id: { $in: [...ids].map((id) => RefLoader.castId(id)) } },
        options,
      )
      .toArray()
    // A populated ref carries the virtuals of its own model (`logo.url`), as the
    // Mongoose `populate` brought.
    const derive = source.definition.derive
    let fields = ModelRegistry.storedFields(source.definition)
    // An inclusion projection picks the fields: a default outside it invented a value
    // (the default INACTIVE `status` on an active MASTER, in every `UserRef`).
    if (projection && Object.values(projection).some(Boolean)) {
      fields = Object.fromEntries(
        Object.entries(fields).filter(([key]) => Boolean(projection[key])),
      )
    }
    const byId = new Map<string, WithId<Document>>()
    for (const found of refs) {
      // Defaults and virtuals of the model on the other side, as `populate` hydrated.
      const ref: WithId<Document> = {
        ...ModelCast.applyDefaults(fields, found),
        _id: found._id,
      }
      if (derive) Object.assign(ref, derive(ref))
      for (const [head, rest] of nestedExclusions)
        RefLoader.excludeNested(ref[head], rest)
      byId.set(String(ref._id), ref)
    }

    for (const [value, set] of found) {
      if (Array.isArray(value)) {
        set(
          value
            .map((item) => {
              const id = ObjectIds.idOfOrNull(item)
              if (!id) return null
              return byId.get(id) ?? null
            })
            .filter((item) => item !== null),
        )
        continue
      }
      const id = ObjectIds.idOfOrNull(value)
      if (id === null) continue
      set(byId.get(id) ?? null)
    }
  }

  /** The (already loaded) documents that live at `path`, to descend into them. */
  private static loadedAt(docs: Document[], path: string): Document[] {
    const out: Document[] = []
    for (const [, , items] of RefLoader.itemsAt(docs, path)) {
      for (const item of items) {
        if (
          typeof item === 'object' &&
          item !== null &&
          !(item instanceof ObjectId)
        )
          out.push(item)
      }
    }
    return out
  }

  /** `populate(tree)`: loads each node, and the children inside what it loaded. */
  static async loadRefTree(docs: Document[], tree: RefNode[]): Promise<void> {
    if (docs.length === 0) return
    for (const node of tree) {
      await RefLoader.loadRefs(docs, node.path, node.source, node.projection)
      if (node.children && node.children.length > 0) {
        await RefLoader.loadRefTree(
          RefLoader.loadedAt(docs, node.path),
          node.children,
        )
      }
    }
  }
}

/**
 * `UserRef` — `_id`, `name` and `email`, and nothing else. The projection is not a
 * performance detail: without it loading the ref would bring the whole document,
 * **password hash included**, and what prevented the leak was the response
 * schema trimming it at the edge. Since the response went out open, the
 * only defense left is not loading the data.
 */
export const USER_REF_PROJECTION = { _id: 1, name: 1, email: 1 } as const
