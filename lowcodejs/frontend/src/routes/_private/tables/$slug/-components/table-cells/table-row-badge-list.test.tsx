import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TableRowBadgeList } from './table-row-badge-list'

describe('TableRowBadgeList', () => {
  it('without received data-slot/data-testid, uses the list ones', () => {
    const html = renderToStaticMarkup(
      <TableRowBadgeList
        values={['A']}
        renderLabel={(value) => value}
      />,
    )
    expect(html).toContain('data-slot="table-row-badge-list"')
    expect(html).toContain('data-testid="badge-list"')
  })

  it('the received ones win, including on the empty cell', () => {
    const props = {
      'data-slot': 'table-row-category-cell',
      'data-testid': 'category-cell',
      renderLabel: (value: string): string => value,
    }
    const cheia = renderToStaticMarkup(
      <TableRowBadgeList
        {...props}
        values={['A']}
      />,
    )
    expect(cheia).toContain('data-testid="category-cell"')
    expect(cheia).not.toContain('badge-list')
    const vazia = renderToStaticMarkup(
      <TableRowBadgeList
        {...props}
        values={[]}
      />,
    )
    expect(vazia).toContain('data-slot="table-row-category-cell"')
  })
})
