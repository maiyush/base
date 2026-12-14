// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { RangeDatepicker, SingleDatepicker } from './datepicker'

describe('Datepicker', () => {
  it('masks the typed digits and hands over the parsed day', async () => {
    const onChange = vi.fn()
    render(
      <SingleDatepicker
        value={null}
        onChange={onChange}
      />,
    )
    const input = screen.getByTestId('datepicker-input')

    await userEvent.type(input, '05102026')

    expect(input).toHaveProperty('value', '05/10/2026')
    expect(onChange).toHaveBeenLastCalledWith({
      startDate: new Date(2026, 9, 5),
      endDate: new Date(2026, 9, 5),
    })
  })

  it('takes a range typed without the separator', async () => {
    const onChange = vi.fn()
    render(
      <RangeDatepicker
        value={null}
        onChange={onChange}
      />,
    )
    const input = screen.getByTestId('datepicker-input')

    await userEvent.type(input, '3112202602012027')

    expect(input).toHaveProperty('value', '31/12/2026 ~ 02/01/2027')
    expect(onChange).toHaveBeenLastCalledWith({
      startDate: new Date(2026, 11, 31),
      endDate: new Date(2027, 0, 2),
    })
  })

  it('ignores letters and does not hand over an impossible day', async () => {
    const onChange = vi.fn()
    render(
      <SingleDatepicker
        value={null}
        onChange={onChange}
      />,
    )
    const input = screen.getByTestId('datepicker-input')

    await userEvent.type(input, 'ab31022026')

    expect(input).toHaveProperty('value', '31/02/2026')
    expect(onChange).not.toHaveBeenCalled()
  })
})
