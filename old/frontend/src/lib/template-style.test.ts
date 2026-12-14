import { describe, expect, it } from 'vitest'

import {
  foregroundFor,
  relativeLuminance,
  templateOverrideCss,
  templateStylesheetHref,
  templateVariables,
} from './template-style'

const NONE = { primaryColor: null, radius: null, fontSans: null }

describe('template-style > href', () => {
  it('points at the API with the version as the cache key', () => {
    expect(
      templateStylesheetHref('https://api.x.test', 'corporate', '1.2.0'),
    ).toBe('https://api.x.test/templates/corporate/theme.css?v=1.2.0')
  })

  it('escapes what is not a plain id', () => {
    expect(templateStylesheetHref('https://api.x.test', 'a/b', '1 0')).toBe(
      'https://api.x.test/templates/a%2Fb/theme.css?v=1%200',
    )
  })
})

describe('template-style > foreground', () => {
  it('picks light text on a dark color and dark text on a light one', () => {
    expect(foregroundFor('#1e3a8a')).toBe('#ffffff')
    expect(foregroundFor('#fde68a')).toBe('#0a0a0a')
  })
})

describe('template-style > luminance', () => {
  it('goes from 0 on black to 1 on white', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1)
    expect(relativeLuminance('#808080')).toBeCloseTo(0.2159, 3)
  })
})

describe('template-style > variables', () => {
  it('writes nothing when there is no adjustment', () => {
    expect(templateVariables(NONE)).toEqual({})
    expect(templateOverrideCss(NONE)).toBe('')
  })

  it('derives the primary foreground from the color', () => {
    expect(templateVariables({ ...NONE, primaryColor: '#1e3a8a' })).toEqual({
      '--primary': '#1e3a8a',
      '--primary-foreground': '#ffffff',
      '--sidebar-primary': '#1e3a8a',
      '--sidebar-primary-foreground': '#ffffff',
    })
  })

  it.each(['red', '#fff', 'url(x)', '#12345; } body { display:none'])(
    'drops the invalid color %s',
    (primaryColor) => {
      expect(templateVariables({ ...NONE, primaryColor })).toEqual({})
    },
  )

  it('keeps a radius in range and drops one out of it', () => {
    expect(templateVariables({ ...NONE, radius: '0.75rem' })).toEqual({
      '--radius': '0.75rem',
    })
    expect(templateVariables({ ...NONE, radius: '2rem' })).toEqual({})
    expect(templateVariables({ ...NONE, radius: '4px' })).toEqual({})
  })

  it('quotes the font family and picks the generic fallback', () => {
    expect(templateVariables({ ...NONE, fontSans: 'Georgia' })).toEqual({
      '--font-geist-sans': '"Georgia", serif',
    })
    expect(templateVariables({ ...NONE, fontSans: 'Inter' })).toEqual({
      '--font-geist-sans': '"Inter", sans-serif',
    })
  })

  it('drops a family that could close the declaration', () => {
    expect(
      templateVariables({ ...NONE, fontSans: 'x"; } body { color:red' }),
    ).toEqual({})
  })

  it('applies the same override to light, dark and the system dark', () => {
    const css = templateOverrideCss({ ...NONE, radius: '1rem' })

    expect(css).toBe(
      [
        'html:root[data-template]{--radius:1rem}',
        'html:root[data-template].dark{--radius:1rem}',
        '@media (prefers-color-scheme: dark){html:root[data-template]:not(.light){--radius:1rem}}',
      ].join('\n'),
    )
  })
})
