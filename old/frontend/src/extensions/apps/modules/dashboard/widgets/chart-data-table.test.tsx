// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ChartDataTable } from './chart-data-table'

describe('ChartDataTable', () => {
  it('lists every point of the chart with its exact value', () => {
    render(
      <ChartDataTable
        caption="Usuários por Status"
        labelHeader="Status"
        valueHeader="Usuários"
        rows={[
          { key: 'Ativos', label: 'Ativos', value: 1200 },
          { key: 'Inativos', label: 'Inativos', value: 3 },
        ]}
      />,
    )

    const table = screen.getByRole('table', { name: 'Usuários por Status' })
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(within(rows[1] ?? table).getByText('Ativos')).toBeDefined()
    expect(within(rows[1] ?? table).getByText('1.200')).toBeDefined()
    expect(screen.getByText('Ver como tabela').tagName).toBe('SUMMARY')
  })
})
