import { describe, expect, it } from 'vitest'

import raw from './styles.css?raw'

// Only the rules count: the comment above the reduced-motion block names the
// old global kill to explain why it is gone.
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '')

describe('reduced motion in styles.css', () => {
  it('has no global kill of animations and transitions', () => {
    expect(css).not.toMatch(/animation-duration:\s*0\.01ms/)
    expect(css).not.toMatch(/transition-duration:\s*0\.01ms/)
  })

  it('drops the movement of popup entrances and keeps their fade', () => {
    const reduced = css.slice(css.indexOf('(prefers-reduced-motion: reduce)'))

    expect(reduced).toMatch(/--tw-enter-scale:\s*1 !important/)
    expect(reduced).toMatch(/--tw-enter-translate-y:\s*0 !important/)
    expect(reduced).not.toMatch(/--tw-enter-opacity/)
  })

  it('turns rise-in into a plain fade', () => {
    const reduced = css.slice(css.indexOf('(prefers-reduced-motion: reduce)'))

    expect(reduced).toMatch(
      /\.animate-rise-in\s*\{\s*animation-name:\s*fade-only/,
    )
  })
})

describe('dark variant in styles.css', () => {
  it('is the chosen class or, with none chosen, the system preference', () => {
    const variant = css.slice(css.indexOf('@custom-variant dark'))

    expect(variant).toMatch(/&:where\(\.dark, \.dark \*\)/)
    expect(variant).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*&:where\(:root:not\(\.light\)/,
    )
  })

  it('declares the dark tokens once, through the variant', () => {
    expect(css).not.toMatch(/^\.dark\s*\{/m)
    expect(css).toMatch(/:root\s*\{\s*@variant dark\s*\{\s*color-scheme: dark;/)
  })
})

describe('z-index scale in styles.css', () => {
  // `frontend.md` §6 (régua #257): a popup opens from inside a dialog or a
  // sheet, so it sits above the modal; toast and tooltip stay on top.
  const ORDER = ['sticky', 'overlay', 'modal', 'dropdown', 'toast', 'tooltip']

  function level(name: string): number {
    const match = new RegExp(`--z-index-${name}:\\s*(\\d+)`).exec(css)
    if (!match?.[1]) throw new Error(`token --z-index-${name} ausente`)
    return Number(match[1])
  }

  it('orders the page layers sticky < overlay < modal < dropdown < toast < tooltip', () => {
    const levels = ORDER.map(level)

    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    expect(new Set(levels).size).toBe(ORDER.length)
  })

  it('leaves no raw page-level z-index in the kit: each layer uses its token', () => {
    const kit = import.meta.glob<string>('./components/ui/*.tsx', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const rawLayers = Object.entries(kit).filter(([, source]) =>
      /\bz-(50|\[\d+\])/.test(source),
    )

    expect(rawLayers.map(([path]) => path)).toEqual([])
  })
})
