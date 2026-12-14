import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { OptionCombobox, toOptions } from './option-combobox'

describe('toOptions', () => {
  it('maps each record to an option', () => {
    const options = toOptions([{ _id: '1', name: 'Admin' }], (group) => ({
      value: group._id,
      label: group.name,
    }))
    expect(options).toEqual([{ value: '1', label: 'Admin' }])
  })

  it('returns the same empty list while there is no data', () => {
    const pick = (item: { id: string }): { value: string; label: string } => ({
      value: item.id,
      label: item.id,
    })
    expect(toOptions(undefined, pick)).toBe(toOptions(undefined, pick))
  })
})

describe('OptionCombobox', () => {
  it('shows the selected option label in place of the placeholder', () => {
    const html = renderToStaticMarkup(
      <OptionCombobox
        slot="group-combobox"
        options={[{ value: '1', label: 'Admin' }]}
        status="success"
        value="1"
        placeholder="Selecione um grupo..."
        emptyText="Nenhum grupo encontrado."
      />,
    )
    expect(html).toContain('data-testid="group-combobox"')
    expect(html).toContain('placeholder="Admin"')
  })

  it('falls back to the placeholder without a selection', () => {
    const html = renderToStaticMarkup(
      <OptionCombobox
        slot="group-combobox"
        options={[]}
        status="pending"
        placeholder="Selecione um grupo..."
        emptyText="Nenhum grupo encontrado."
      />,
    )
    expect(html).toContain('placeholder="Selecione um grupo..."')
  })
})
