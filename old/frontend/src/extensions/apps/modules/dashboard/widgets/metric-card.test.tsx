import { UsersIcon } from '@phosphor-icons/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { MetricCard } from './metric-card'

describe('MetricCard', () => {
  it('formats the number for pt-BR and keeps the card test id', () => {
    const html = renderToStaticMarkup(
      <MetricCard
        title="Usuarios"
        value={1234}
        icon={UsersIcon}
      />,
    )
    expect(html).toContain('data-testid="stat-card-Usuarios"')
    expect(html).toContain('1.234')
  })
})
