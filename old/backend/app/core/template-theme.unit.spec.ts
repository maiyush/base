import { describe, expect, it } from 'vitest'

import { TemplateTheme } from './template-theme'

const LIGHT = ':root[data-template="acme"] { --primary: oklch(0.4 0.1 200); }'
const DARK =
  ':root[data-template="acme"].dark { --primary: oklch(0.7 0.1 200); }'

describe('template > theme', () => {
  const fonts = new Set(['inter.woff2'])

  it('accepts variables under the template selectors', () => {
    const result = TemplateTheme.theme('acme', `${LIGHT}\n${DARK}`, fonts)

    expect(result.isRight()).toBe(true)
  })

  it('accepts @font-face for a declared file and rewrites the path', () => {
    const css = `@font-face { font-family: "Inter"; src: url("./fonts/inter.woff2") format("woff2"); font-weight: 400; }\n${LIGHT}`

    const result = TemplateTheme.theme('acme', css, fonts)

    expect(result.value).toContain('url("/templates/acme/fonts/inter.woff2")')
  })

  it('refuses @import', () => {
    const result = TemplateTheme.theme(
      'acme',
      `@import url("https://x.test/a.css");\n${LIGHT}`,
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_IMPORT' })
  })

  it('refuses a selector outside the template', () => {
    const result = TemplateTheme.theme(
      'acme',
      'body { --primary: red; }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_SELECTOR' })
  })

  it('refuses the selector of another template', () => {
    const result = TemplateTheme.theme(
      'acme',
      ':root[data-template="default"] { --primary: red; }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_SELECTOR' })
  })

  it('refuses a declaration that is not a variable', () => {
    const result = TemplateTheme.theme(
      'acme',
      ':root[data-template="acme"] { background: red; }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_DECLARATION' })
  })

  it('refuses url() inside a variable', () => {
    const result = TemplateTheme.theme(
      'acme',
      ':root[data-template="acme"] { --bg: url(https://x.test/a.png); }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_URL' })
  })

  it('refuses a font file the manifest does not declare', () => {
    const result = TemplateTheme.theme(
      'acme',
      '@font-face { font-family: "X"; src: url("./fonts/other.woff2"); }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_URL' })
  })

  it('refuses a font url that climbs out of the fonts folder', () => {
    const result = TemplateTheme.theme(
      'acme',
      '@font-face { font-family: "X"; src: url("./fonts/../../secret.woff2"); }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_URL' })
  })

  it('refuses css escapes, which could hide url or @import', () => {
    const result = TemplateTheme.theme(
      'acme',
      ':root[data-template="acme"] { --a: \\75rl(x); }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_ESCAPE' })
  })

  it('refuses nested blocks', () => {
    const result = TemplateTheme.theme(
      'acme',
      '@media print { :root[data-template="acme"] { --a: 1; } }',
      fonts,
    )

    expect(result.value).toMatchObject({ code: 'TEMPLATE_CSS_STRUCTURE' })
  })
})

describe('template > color-scheme', () => {
  it('accepts color-scheme with a known value and refuses any other', () => {
    const ok = TemplateTheme.theme(
      'acme',
      ':root[data-template="acme"] { color-scheme: dark; }',
      new Set(),
    )
    const bad = TemplateTheme.theme(
      'acme',
      ':root[data-template="acme"] { color-scheme: url(x); }',
      new Set(),
    )

    expect(ok.isRight()).toBe(true)
    expect(bad.value).toMatchObject({ code: 'TEMPLATE_CSS_DECLARATION' })
  })

  it('serves the dark block again for a visitor who follows the system', () => {
    const result = TemplateTheme.theme(
      'acme',
      `${LIGHT}\n${DARK}`,
      new Set<string>(),
    )

    expect(result.value).toContain(
      '@media (prefers-color-scheme: dark) {\n  :root[data-template="acme"]:not(.light) { --primary: oklch(0.7 0.1 200); }\n}',
    )
  })
})
