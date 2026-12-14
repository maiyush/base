import { describe, expect, it } from 'vitest'

import { makeMenu } from '#/lib/test-factories'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { buildMenuPositionLabels } from './menu-sort'

// The label only reads id, parent, order and name; the rest comes neutral from the factory.
function menu(
  _id: string,
  parent: string | null,
  order: number,
): AdministratorMenuShowResponse {
  return makeMenu({ _id, name: _id, parent, order })
}

/**
 * Two siblings with the same saved `order` (the old "Inserir apos X" did not
 * push the others) showed "Posicao 1" twice in the listing.
 */
describe('buildMenuPositionLabels', () => {
  it('does not repeat a position when the saved order is duplicated', () => {
    const labels = buildMenuPositionLabels([
      menu('a', null, 0),
      menu('b', null, 1),
      menu('c', null, 1),
      menu('filho-1', 'a', 0),
      menu('filho-2', 'a', 0),
    ])

    expect(labels.get('a')).toBe('1')
    expect(labels.get('b')).toBe('2')
    expect(labels.get('c')).toBe('3')
    expect(labels.get('filho-1')).toBe('1.1')
    expect(labels.get('filho-2')).toBe('1.2')
  })

  it('in descending order the label is still the item position', () => {
    const labels = buildMenuPositionLabels(
      [menu('a', null, 0), menu('b', null, 1), menu('c', null, 2)],
      'desc',
    )

    expect(labels.get('a')).toBe('1')
    expect(labels.get('c')).toBe('3')
  })
})
