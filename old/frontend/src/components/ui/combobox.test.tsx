// @vitest-environment jsdom
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Combobox, ComboboxInput } from './combobox'

type Item = { _id: string; name: string }

const ITEMS: Array<Item> = [
  { _id: 'a', name: 'Alfa' },
  { _id: 'b', name: 'Beta' },
]

describe('ComboboxInput', () => {
  it('the Base UI primitive clears the value on Esc with the list closed', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    render(
      <ComboboxPrimitive.Root
        items={ITEMS}
        value={ITEMS[0]}
        onValueChange={onValueChange}
        itemToStringLabel={(item: Item) => item.name}
      >
        <ComboboxPrimitive.Input />
      </ComboboxPrimitive.Root>,
    )
    screen.getByRole('combobox').focus()
    await user.keyboard('{Escape}')
    expect(onValueChange).toHaveBeenCalledWith(null, expect.anything())
  })

  it('Esc with the list closed keeps the selected value', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    const onKeyDown = vi.fn()
    render(
      <Combobox
        items={ITEMS}
        value={ITEMS[0]}
        onValueChange={onValueChange}
        itemToStringLabel={(item: Item) => item.name}
      >
        <ComboboxInput onKeyDown={onKeyDown} />
      </Combobox>,
    )
    const input = screen.getByRole('combobox')
    input.focus()
    await user.keyboard('{Escape}')
    expect(onValueChange).not.toHaveBeenCalled()
    expect(onKeyDown).toHaveBeenCalled()
    expect(input).toHaveProperty('value', 'Alfa')
  })
})
