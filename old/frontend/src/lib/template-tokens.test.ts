import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { relativeLuminance } from './template-style'

/**
 * `styles.css` is the `default` template: its `:root` tokens and its dark ones
 * (the `@variant dark` block) must be the same as the ones in
 * `templates/default/theme.css`, or switching to `default` would change the
 * look of the platform. Both files are edited by hand, so this test is what
 * holds the mirror.
 */
const STYLES = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf-8')
const THEME = readFileSync(
  join(process.cwd(), '../templates/default/theme.css'),
  'utf-8',
)

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** The declarations of the block that opens with `selector {`, in alphabetical order. */
function declarations(css: string, selector: string): Array<string> {
  const clean = stripComments(css)
  const start = clean.indexOf(`${selector} {`)
  if (start < 0) return []

  const body = clean.slice(
    clean.indexOf('{', start) + 1,
    clean.indexOf('}', start),
  )
  return body
    .split(';')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .sort()
}

describe('template default > tokens', () => {
  it(':root of styles.css matches the default theme', () => {
    const base = declarations(STYLES, ':root')

    expect(base.length).toBeGreaterThan(20)
    expect(declarations(THEME, ':root[data-template="default"]')).toEqual(base)
  })

  it('the dark tokens of styles.css match the default theme', () => {
    const base = declarations(STYLES, '@variant dark')

    expect(base.length).toBeGreaterThan(20)
    expect(declarations(THEME, ':root[data-template="default"].dark')).toEqual(
      base,
    )
  })
})

const TEMPLATES_DIR = join(process.cwd(), '../templates')
const TEMPLATES = readdirSync(TEMPLATES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

function themeOf(id: string): string {
  return readFileSync(join(TEMPLATES_DIR, id, 'theme.css'), 'utf-8')
}

/** `--name: value` pairs of a block, as a map. */
function variables(css: string, selector: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const declaration of declarations(css, selector)) {
    const colon = declaration.indexOf(':')
    map.set(
      declaration.slice(0, colon).trim(),
      declaration.slice(colon + 1).trim(),
    )
  }
  return map
}

function names(map: Map<string, string>): Array<string> {
  return [...map.keys()].filter((name) => name.startsWith('--')).sort()
}

/** sRGB gamma of a linear channel, clamped to the gamut. */
function encode(linear: number): number {
  const clamped = Math.min(1, Math.max(0, linear))
  if (clamped <= 0.0031308) return clamped * 12.92
  return 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055
}

function toHexByte(linear: number): string {
  return Math.round(encode(linear) * 255)
    .toString(16)
    .padStart(2, '0')
}

const OKLCH = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/
const HEX = /^#[0-9a-fA-F]{6}$/

/** `#rrggbb` of an opaque `oklch()` or hex value (OKLab -> linear sRGB, clamped to the gamut). */
function hexOf(value: string): string {
  if (HEX.test(value)) return value
  const match = OKLCH.exec(value)
  if (!match) throw new Error(`color not supported by the test: ${value}`)

  const lightness = Number(match[1])
  const chroma = Number(match[2])
  const hue = (Number(match[3]) * Math.PI) / 180
  const a = chroma * Math.cos(hue)
  const b = chroma * Math.sin(hue)
  const l = Math.pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3)
  const m = Math.pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3)
  const s = Math.pow(lightness - 0.0894841775 * a - 1.291485548 * b, 3)

  return (
    '#' +
    toHexByte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) +
    toHexByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) +
    toHexByte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  )
}

function contrast(foreground: string, background: string): number {
  const one = relativeLuminance(hexOf(foreground))
  const two = relativeLuminance(hexOf(background))
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
}

/** Text over surface pairs that the platform renders; WCAG AA asks 4.5:1. */
const PAIRS = [
  ['--foreground', '--background'],
  ['--card-foreground', '--card'],
  ['--popover-foreground', '--popover'],
  ['--primary-foreground', '--primary'],
  ['--secondary-foreground', '--secondary'],
  ['--muted-foreground', '--muted'],
  ['--muted-foreground', '--background'],
  ['--accent-foreground', '--accent'],
  ['--link', '--background'],
  ['--link', '--muted'],
  ['--sidebar-foreground', '--sidebar'],
  ['--sidebar-primary-foreground', '--sidebar-primary'],
] as const

describe('templates > every theme', () => {
  const base = themeOf('default')
  const light = names(variables(base, ':root[data-template="default"]'))
  const dark = names(variables(base, ':root[data-template="default"].dark'))

  it('finds the templates folder', () => {
    expect(TEMPLATES).toContain('default')
  })

  describe.each(TEMPLATES)('%s', (id) => {
    const css = themeOf(id)
    const lightBlock = variables(css, `:root[data-template="${id}"]`)
    // The dark block inherits what it leaves out (radius, fonts) from the light one.
    const darkBlock = new Map([
      ...lightBlock,
      ...variables(css, `:root[data-template="${id}"].dark`),
    ])

    it('declares the same tokens as the default', () => {
      expect(names(lightBlock)).toEqual(light)
      expect(
        names(variables(css, `:root[data-template="${id}"].dark`)),
      ).toEqual(dark)
    })

    it.each(PAIRS)('light: %s over %s passes AA', (text, surface) => {
      expect(
        contrast(lightBlock.get(text) ?? '', lightBlock.get(surface) ?? ''),
      ).toBeGreaterThanOrEqual(4.5)
    })

    it.each(PAIRS)('dark: %s over %s passes AA', (text, surface) => {
      expect(
        contrast(darkBlock.get(text) ?? '', darkBlock.get(surface) ?? ''),
      ).toBeGreaterThanOrEqual(4.5)
    })
  })
})
