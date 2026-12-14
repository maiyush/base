import { TEMPLATE_RADIUS_RANGE } from '@lowcodejs/shared'

/**
 * The theme of the administrative area: the `<link>` of the active template's
 * `theme.css` and the fine adjustments (primary color, radius, font) as CSS
 * variables over it.
 *
 * The backend already validated what it stores, and the value is validated again
 * here: it goes into a `<style>`, and CSS built by string does not trust what
 * came over the network.
 */

export type TemplateAdjustments = {
  readonly primaryColor: string | null
  readonly radius: string | null
  readonly fontSans: string | null
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const REM = /^(\d+(?:\.\d+)?)rem$/
const FAMILY = /^[\w -]{1,64}$/

const LIGHT_TEXT = '#ffffff'
const DARK_TEXT = '#0a0a0a'

/** The template `theme.css`; `?v=` busts the immutable cache when the version goes up. */
export function templateStylesheetHref(
  baseUrl: string,
  id: string,
  version: string,
): string {
  const path = `/templates/${encodeURIComponent(id)}/theme.css`
  return `${baseUrl}${path}?v=${encodeURIComponent(version)}`
}

function channel(hex: string, start: number): number {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255
  if (value <= 0.03928) return value / 12.92
  return Math.pow((value + 0.055) / 1.055, 2.4)
}

/** WCAG relative luminance of a `#rrggbb` color. */
export function relativeLuminance(hex: string): number {
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  )
}

/** Text over the primary color: the one with more contrast (WCAG), to keep axe green. */
export function foregroundFor(hex: string): string {
  const luminance = relativeLuminance(hex)
  const onLight = 1.05 / (luminance + 0.05)
  const onDark = (luminance + 0.05) / (0.0033 + 0.05)
  if (onLight >= onDark) return LIGHT_TEXT
  return DARK_TEXT
}

function genericFor(family: string): string {
  if (family === 'Georgia') return 'serif'
  if (family === 'Courier New') return 'monospace'
  return 'sans-serif'
}

/**
 * The variables of the adjustment. An invalid value is left out, and the
 * template theme stays as it is: it never becomes broken CSS.
 */
export function templateVariables(
  adjustments: TemplateAdjustments,
): Record<string, string> {
  const variables: Record<string, string> = {}

  const { primaryColor, radius, fontSans } = adjustments
  if (primaryColor && HEX_COLOR.test(primaryColor)) {
    const foreground = foregroundFor(primaryColor)
    variables['--primary'] = primaryColor
    variables['--primary-foreground'] = foreground
    variables['--sidebar-primary'] = primaryColor
    variables['--sidebar-primary-foreground'] = foreground
  }

  const size = Number(REM.exec(radius ?? '')?.[1])
  if (
    radius &&
    size >= TEMPLATE_RADIUS_RANGE.min &&
    size <= TEMPLATE_RADIUS_RANGE.max
  ) {
    variables['--radius'] = radius
  }

  if (fontSans && FAMILY.test(fontSans)) {
    variables['--font-geist-sans'] = `"${fontSans}", ${genericFor(fontSans)}`
  }

  return variables
}

/**
 * The adjustment `<style>`. `html:root[data-template]` outweighs the theme's
 * `:root[data-template="<id>"]` (and the `.dark` variant too), so the
 * adjustment wins without `!important` and holds in both modes. The system-dark
 * copy of the theme (`:not(.light)` under `prefers-color-scheme`, added by the
 * backend) gets its own, as specific as that one.
 */
export function templateOverrideCss(adjustments: TemplateAdjustments): string {
  const entries = Object.entries(templateVariables(adjustments))
  if (entries.length === 0) return ''

  const body = entries.map(([name, value]) => `${name}:${value}`).join(';')
  return [
    `html:root[data-template]{${body}}`,
    `html:root[data-template].dark{${body}}`,
    `@media (prefers-color-scheme: dark){html:root[data-template]:not(.light){${body}}}`,
  ].join('\n')
}
