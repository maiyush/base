import { describe, expect, it } from 'vitest'

import { buildChartStyle } from './chart'

/**
 * The chart `<style>` is the only `dangerouslySetInnerHTML` in the repository.
 * What goes into it (`id`, config key and color) becomes raw CSS.
 */
describe('buildChartStyle', () => {
  it('emits the custom property of each series', () => {
    const css = buildChartStyle('chart-x', {
      vendas: { color: 'hsl(var(--chart-1))' },
    })
    expect(css).toContain('[data-chart=chart-x]')
    expect(css).toContain('--color-vendas: hsl(var(--chart-1));')
  })

  it('drops a key that would escape the rule block', () => {
    const css = buildChartStyle('chart-x', {
      'a}html{background:url(x)': { color: 'red' },
    })
    expect(css).not.toContain('html{')
    expect(css).not.toContain('--color-a}')
  })

  it('drops a color that closes the declaration', () => {
    const css = buildChartStyle('chart-x', {
      vendas: { color: 'red}html{background:red' },
    })
    expect(css).not.toContain('html{')
  })

  it('emits nothing when the id itself is hostile', () => {
    expect(
      buildChartStyle('x] {} html { background: red } [data-chart=y', {
        vendas: { color: 'red' },
      }),
    ).toBe('')
  })
})
