// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SidebarItemIcon } from './sidebar'

function iconSrc(iconUrl: string): string | null {
  const { container } = render(
    <SidebarItemIcon item={{ title: 'Clients', url: '/x', iconUrl }} />,
  )
  return container.querySelector('img')?.getAttribute('src') ?? null
}

describe('SidebarItemIcon', () => {
  it('shows an icon from an http(s) or app address', () => {
    expect(iconSrc('https://bucket.example/icon.png')).toBe(
      'https://bucket.example/icon.png',
    )
    expect(iconSrc('/storage/icon.png')).toBe('/storage/icon.png')
  })

  it('drops the image when the address fails the same guard as the link', () => {
    expect(iconSrc('javascript:alert(1)')).toBeNull()
    expect(iconSrc('//tracker.example/px.gif')).toBeNull()
    expect(iconSrc('data:image/svg+xml,<svg/>')).toBeNull()
  })
})
