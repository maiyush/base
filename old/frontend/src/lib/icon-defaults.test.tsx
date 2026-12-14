// @vitest-environment jsdom
import { IconContext, TrashIcon } from '@phosphor-icons/react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ICON_DEFAULTS } from './icon-defaults'

describe('ICON_DEFAULTS', () => {
  it('hides icons from assistive tech and keeps the 1em box', () => {
    const { container } = render(
      <IconContext.Provider value={ICON_DEFAULTS}>
        <TrashIcon />
      </IconContext.Provider>,
    )

    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(svg?.getAttribute('width')).toBe('1em')
    expect(svg?.getAttribute('height')).toBe('1em')
    expect(svg?.getAttribute('fill')).toBe('currentColor')
  })

  it('lets a meaningful icon opt back in with its own props', () => {
    const { getByRole } = render(
      <IconContext.Provider value={ICON_DEFAULTS}>
        <TrashIcon
          aria-hidden={false}
          role="img"
          aria-label="Lixeira"
        />
      </IconContext.Provider>,
    )

    expect(getByRole('img', { name: 'Lixeira' })).toBeDefined()
  })
})
