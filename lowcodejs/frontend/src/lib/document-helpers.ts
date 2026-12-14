import { FIELD_TYPE } from '#/lib/entity'
import type { RowReadValue } from '#/lib/row-read'
import { readList, readText } from '#/lib/row-read'
import { resolveLayoutField } from '#/lib/table'
import { textOf } from '#/lib/text-of'
import { walkTree } from '#/lib/tree-nodes'
import type {
  Category,
  LayoutFields,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

export type DocBlock = {
  id: string
  // Optional: a table without a short text field has no title. The `!` that
  // asserted it hid from the compiler the document view breaking on it.
  titleField?: WorkspaceFieldShowResponse
  bodyField?: WorkspaceFieldShowResponse
}

export type CatNode = { id: string; label: string; children?: Array<CatNode> }

type CategoryInput = {
  id: string
  label: string
  selectable?: boolean
  children?: Array<CategoryInput>
}

/**
 * The screen tree (without `children` on the leaves) in the `Category` the API
 * receives: the document index and the field category editor.
 */
export function toCategoryTree(nodes: Array<CategoryInput>): Array<Category> {
  return nodes.map((node) => ({
    id: node.id,
    label: node.label,
    selectable: node.selectable,
    children: toCategoryTree(node.children ?? []),
  }))
}

export function headerSorter(order: ReadonlyArray<string>) {
  return (
    a: WorkspaceFieldShowResponse,
    b: WorkspaceFieldShowResponse,
  ): number => {
    const idxA = order.indexOf(a._id)
    const idxB = order.indexOf(b._id)
    let rankA = idxA
    if (idxA === -1) rankA = Infinity
    let rankB = idxB
    if (idxB === -1) rankB = Infinity
    return rankA - rankB
  }
}

export function firstCategoryField(
  headers: ReadonlyArray<WorkspaceFieldShowResponse>,
  order: ReadonlyArray<string>,
  layoutFields?: LayoutFields | null,
): WorkspaceFieldShowResponse | undefined {
  const sorted = headers.filter((h) => !h.trashed).sort(headerSorter(order))
  return resolveLayoutField(
    sorted,
    layoutFields,
    'category',
    FIELD_TYPE.CATEGORY,
  )
}

export function buildDepthMap(
  nodes: ReadonlyArray<CatNode>,
): Map<string, number> {
  const map = new Map<string, number>()
  walkTree(nodes, (node, depth) => map.set(node.id, depth))
  return map
}

export function buildLabelMap(
  nodes: ReadonlyArray<CatNode>,
): Map<string, string> {
  const map = new Map<string, string>()
  walkTree(nodes, (node) => map.set(node.id, node.label))
  return map
}

export function buildDocBlocks(
  headersOrdered: Array<WorkspaceFieldShowResponse>,
  layoutFields?: LayoutFields | null,
): Array<DocBlock> {
  const h = headersOrdered.filter((x) => !x.trashed)

  const blocks: Array<DocBlock> = []

  const titleField = resolveLayoutField(
    h,
    layoutFields,
    'title',
    FIELD_TYPE.TEXT_SHORT,
  )
  const bodyField = resolveLayoutField(
    h,
    layoutFields,
    'description',
    FIELD_TYPE.TEXT_LONG,
  )

  blocks.push({
    id: `block-${titleField?.slug ?? 'sem-titulo'}`,
    titleField,
    bodyField,
  })

  return blocks
}

export function getStr(v: RowReadValue): string {
  return readText(v) ?? ''
}

export function rowMatchesCategory(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
  selectedId: string | null,
  descendantsMap?: Map<string, Set<string>>,
): boolean {
  if (!selectedId) return true

  const allowed = new Set<string>([
    selectedId,
    ...(descendantsMap?.get(selectedId) ?? new Set<string>()),
  ])

  const v = row[categorySlug]

  const text = readText(v)
  if (text !== null) return allowed.has(text)
  return readList(v).some((id) => allowed.has(textOf(id)))
}

/** Leaf depth in the tree map; root (or no leaf) is zero. */
function rowLeafDepth(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
  depthMap: Map<string, number>,
): number {
  const leaf = getRowLeafId(row, categorySlug)
  if (!leaf) return 0
  return depthMap.get(leaf) ?? 0
}

export function rowIndentPxFromLeaf(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
  depthMap: Map<string, number>,
): number {
  return rowLeafDepth(row, categorySlug, depthMap) * 16
}

export function rowHeadingLevelFromLeaf(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
  depthMap: Map<string, number>,
): number {
  const depth = rowLeafDepth(row, categorySlug, depthMap)
  return Math.max(2, Math.min(6, 2 + depth))
}

export function rowLeafLabel(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
  labelMap: Map<string, string>,
): string | null {
  const leaf = getRowLeafId(row, categorySlug)
  if (!leaf) return null
  return labelMap.get(leaf) ?? null
}

/** The position of each category in the pre-order tree. */
export function buildCategoryOrderMap(
  nodes: ReadonlyArray<CatNode>,
): Map<string, number> {
  const map = new Map<string, number>()
  let index = 0
  walkTree(nodes, (node) => {
    map.set(node.id, index)
    index += 1
  })
  return map
}

/**
 * The leaf of the row category: the last id of the path when the field is an array,
 * the value itself when it is a string. Any other shape has no leaf.
 */
export function getRowLeafId(
  row: WorkspaceRowShowResponse,
  categorySlug: string,
): string | null {
  const v = row[categorySlug]
  return readText(readList(v).at(-1)) ?? readText(v)
}

export function buildDescendantsMap(
  nodes: Array<CatNode>,
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>()

  function collectDescendants(node: CatNode): Set<string> {
    const set = new Set<string>()
    if (node.children?.length) {
      for (const child of node.children) {
        set.add(child.id)
        for (const x of collectDescendants(child)) set.add(x)
      }
    }
    map.set(node.id, set)
    return set
  }

  for (const n of nodes) collectDescendants(n)
  return map
}
