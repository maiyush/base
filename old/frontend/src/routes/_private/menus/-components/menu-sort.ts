import { sortByPosition } from '#/lib/menu/menu'
import { groupByParent, menuParentId } from '#/lib/menu/menu-ref'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

export function hasParent(menu: AdministratorMenuShowResponse): boolean {
  return Boolean(menuParentId(menu))
}

export function buildMenuPositionLabels(
  data: Array<AdministratorMenuShowResponse>,
  direction: 'asc' | 'desc' = 'asc',
): Map<string, string> {
  const childrenByParent = groupByParent(data)
  const labels = new Map<string, string>()

  function appendLabels(parentId: string | null, parentLabel?: string): void {
    const group = childrenByParent.get(parentId) ?? []
    const siblings = sortByPosition(group, direction)
    // The label is the item position among the siblings (in ascending order), and
    // not the raw `order`: two siblings with the same saved `order` showed the
    // same duplicated "Posicao" in the listing.
    const rank = new Map(
      sortByPosition(group, 'asc').map((menu, index) => [menu._id, index]),
    )

    // The displayed position is 1-based at every level ("1 Dev Suite",
    // "1.1 Gestao"); the saved `order` stays 0-based.
    siblings.forEach((menu) => {
      const position = (rank.get(menu._id) ?? 0) + 1
      let label = String(position)
      if (parentLabel) label = parentLabel.concat('.').concat(String(position))

      labels.set(menu._id, label)
      appendLabels(menu._id, label)
    })
  }

  appendLabels(null)

  return labels
}
