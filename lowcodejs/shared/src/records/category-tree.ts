import type { Category } from './field.js'

/**
 * The reserved values of a CATEGORY filter in the query string: `NONE` in
 * `?<slug>=` asks for the rows without any category (the "Sem classificação"
 * folder of the FILES style, a filter and not a tree node) and `SUBFOLDERS`
 * in `?<slug>-subfolders=` brings the descendants of each node too. Text, not
 * `true`: the app router turns `true` into a boolean and the dynamic filter
 * drops booleans.
 */
export const CATEGORY_FILTER = {
  NONE: '__none__',
  SUBFOLDERS: 'include',
} as const

/**
 * The option tree of a CATEGORY field (`field.category`): pure rules
 * over data at hand, without a database. The use case, the field value, the payload
 * validator and the form plugins walked the same tree each one with
 * its own recursion. None mutates the received tree: insertion and removal return
 * another one.
 */
export class CategoryTree {
  /** The first node (pre-order, depth-first) that satisfies `match`. */
  static find(
    nodes: readonly Category[],
    match: (node: Category) => boolean,
  ): Category | null {
    for (const node of nodes) {
      if (match(node)) return node
      const below = CategoryTree.find(node.children ?? [], match)
      if (below) return below
    }
    return null
  }

  /**
   * The labels from the root to the first node that satisfies `match`, or `null`. The
   * predicate belongs to the caller (exact id, case-insensitive label...).
   */
  static path(
    nodes: readonly Category[],
    match: (node: Category) => boolean,
  ): string[] | null {
    for (const node of nodes) {
      if (match(node)) return [node.label]
      const below = CategoryTree.path(node.children ?? [], match)
      if (below) return [node.label, ...below]
    }
    return null
  }

  /**
   * Each node in pre-order, transformed by `map` (which may return more than one
   * value per node: the id and the normalized label, for example).
   */
  static flatten<T>(
    nodes: readonly Category[],
    map: (node: Category) => T[],
  ): T[] {
    const out: T[] = []
    for (const node of nodes) {
      out.push(...map(node))
      out.push(...CategoryTree.flatten(node.children ?? [], map))
    }
    return out
  }

  /** The ids of every node, in pre-order. */
  static ids(nodes: readonly Category[]): string[] {
    return CategoryTree.flatten(nodes, (node) => [node.id])
  }

  /**
   * `node` as the last child of **every** node with id `parentId`. `inserted` says whether
   * any matched; without a parent, the tree comes back the same.
   */
  static insert(
    nodes: readonly Category[],
    parentId: string,
    node: Category,
  ): { tree: Category[]; inserted: boolean } {
    let inserted = false

    const tree = nodes.map((entry) => {
      if (entry.id === parentId) {
        inserted = true
        return { ...entry, children: [...(entry.children ?? []), node] }
      }

      if (entry.children?.length) {
        const result = CategoryTree.insert(entry.children, parentId, node)
        if (result.inserted) {
          inserted = true
          return { ...entry, children: result.tree }
        }
      }

      return entry
    })

    return { tree, inserted }
  }

  /**
   * The tree without the `categoryId` node (and without its descendants). `removedIds`
   * are the node and its descendants, in pre-order; empty when nothing matched.
   */
  static remove(
    nodes: readonly Category[],
    categoryId: string,
  ): { tree: Category[]; removedIds: string[] } {
    let removedIds: string[] = []

    const tree = nodes
      .filter((entry) => {
        if (entry.id === categoryId) {
          removedIds = CategoryTree.ids([entry])
          return false
        }
        return true
      })
      .map((entry) => {
        if (!entry.children?.length) return entry

        const result = CategoryTree.remove(entry.children, categoryId)
        if (result.removedIds.length) {
          removedIds = result.removedIds
          return { ...entry, children: result.tree }
        }
        return entry
      })

    return { tree, removedIds }
  }
  /**
   * `node` at position `index` among the children of `parentId` (the root when
   * `null`); without `index`, or past the end, it goes last. `inserted` is false
   * when the parent does not exist.
   */
  static insertAt(
    nodes: readonly Category[],
    parentId: string | null,
    node: Category,
    index?: number,
  ): { tree: Category[]; inserted: boolean } {
    const placed = (siblings: readonly Category[]): Category[] => {
      const at = Math.max(
        0,
        Math.min(index ?? siblings.length, siblings.length),
      )
      return [...siblings.slice(0, at), node, ...siblings.slice(at)]
    }

    if (parentId === null) return { tree: placed(nodes), inserted: true }

    let inserted = false
    const tree = nodes.map((entry) => {
      if (inserted) return entry
      if (entry.id === parentId) {
        inserted = true
        return { ...entry, children: placed(entry.children ?? []) }
      }
      if (!entry.children?.length) return entry

      const result = CategoryTree.insertAt(
        entry.children,
        parentId,
        node,
        index,
      )
      if (!result.inserted) return entry
      inserted = true
      return { ...entry, children: result.tree }
    })

    return { tree, inserted }
  }

  /** The children of `parentId` (the root when `null`); empty when the parent does not exist. */
  static children(
    nodes: readonly Category[],
    parentId: string | null,
  ): Category[] {
    if (parentId === null) return [...nodes]
    return (
      CategoryTree.find(nodes, (node) => node.id === parentId)?.children ?? []
    )
  }

  /** The parent id of `categoryId` (`null` at the root); `undefined` when it does not exist. */
  static parentId(
    nodes: readonly Category[],
    categoryId: string,
    parentId: string | null = null,
  ): string | null | undefined {
    for (const node of nodes) {
      if (node.id === categoryId) return parentId
      const below = CategoryTree.parentId(
        node.children ?? [],
        categoryId,
        node.id,
      )
      if (below !== undefined) return below
    }
    return undefined
  }

  /** The subtree of `node` with new ids (`newId` per node), to copy and paste. */
  static clone(node: Category, newId: () => string): Category {
    return {
      ...node,
      id: newId(),
      children: (node.children ?? []).map((child) =>
        CategoryTree.clone(child, newId),
      ),
    }
  }
  /**
   * The tree that arrives through the field edit, with the folder permissions
   * of `current` (by node id). The field PUT asks UPDATE_FIELD, and a folder
   * permission asks UPDATE_TABLE: what comes in the body is dropped, the
   * stored one stays.
   */
  static carryPermissions(
    incoming: readonly Category[],
    current: readonly Category[],
  ): Category[] {
    return incoming.map((node) => {
      const { permissions, ...rest } = node
      const stored = CategoryTree.find(current, (entry) => entry.id === node.id)
      const children = CategoryTree.carryPermissions(
        node.children ?? [],
        current,
      )
      if (!stored?.permissions) return { ...rest, children }
      return { ...rest, children, permissions: stored.permissions }
    })
  }
}
