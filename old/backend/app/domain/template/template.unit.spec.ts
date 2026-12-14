import type { TemplateManifest } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { Template } from './template.entity'

const MANIFEST: TemplateManifest = {
  id: 'acme',
  name: 'Acme',
  version: '1.0.0',
  author: 'Acme',
  description: null,
  preview: null,
  fonts: [
    { family: 'Inter', file: 'inter.woff2', weight: '400', style: 'normal' },
  ],
  supports: { darkMode: true },
  customizable: ['primary', 'radius'],
}

describe('template > adjust', () => {
  it('accepts a hex color, a radius in range and a declared font', () => {
    const result = Template.adjust(
      { ...MANIFEST, customizable: ['primary', 'radius', 'fontSans'] },
      {
        TEMPLATE_PRIMARY_COLOR: '#1a2b3c',
        TEMPLATE_RADIUS: '0.75rem',
        TEMPLATE_FONT_SANS: 'Inter',
      },
    )

    expect(result.isRight()).toBe(true)
  })

  it('refuses an adjustment the manifest does not list', () => {
    const result = Template.adjust(MANIFEST, { TEMPLATE_FONT_SANS: 'Inter' })

    expect(result.value).toEqual({
      code: 'TEMPLATE_ADJUSTMENT_NOT_ALLOWED',
      field: 'TEMPLATE_FONT_SANS',
    })
  })

  it.each(['red', '#fff', '#12345g', 'url(x)', '#1234567'])(
    'refuses the color %s',
    (color) => {
      const result = Template.adjust(MANIFEST, {
        TEMPLATE_PRIMARY_COLOR: color,
      })

      expect(result.value).toMatchObject({
        code: 'TEMPLATE_ADJUSTMENT_INVALID',
      })
    },
  )

  it.each(['2rem', '-1rem', '10px', 'rem'])(
    'refuses the radius %s',
    (radius) => {
      const result = Template.adjust(MANIFEST, { TEMPLATE_RADIUS: radius })

      expect(result.value).toMatchObject({
        code: 'TEMPLATE_ADJUSTMENT_INVALID',
      })
    },
  )

  it('accepts a system font and refuses an unknown one', () => {
    const open = { ...MANIFEST, customizable: ['fontSans' as const] }

    expect(
      Template.adjust(open, { TEMPLATE_FONT_SANS: 'Georgia' }).isRight(),
    ).toBe(true)
    expect(
      Template.adjust(open, { TEMPLATE_FONT_SANS: 'Comic Sans' }).value,
    ).toMatchObject({ code: 'TEMPLATE_ADJUSTMENT_INVALID' })
  })

  it('lets null clear an adjustment even when the manifest does not list it', () => {
    const result = Template.adjust(MANIFEST, { TEMPLATE_FONT_SANS: null })

    expect(result.isRight()).toBe(true)
  })
})
