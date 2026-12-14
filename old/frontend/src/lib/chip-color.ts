// Styles of the colored chips (dropdown option, category, kanban list).
//
// The color comes from the database and can be any hex. The previous version derived the text
// from the background hue itself (darkening in the light theme, lightening in the dark one)
// over an `rgba(color, alpha)` background. Three problems with that:
//
// 1. Contrast was never validated. "Darkening the hue" brings text and background closer
//    when both come from the same color; we measured 1.17:1 to 1.72:1 on a board in dark
//    theme, against the 4.5:1 WCAG AA requires.
// 2. `isDarkMode()` read `document.documentElement.classList` during render.
//    On SSR there is no `document`, so the server HTML always came out with the
//    light theme colors. And since it is an imperative read inside a pure function,
//    switching the theme re-rendered nothing: the color went stale.
// 3. The translucent background was composited over a surface the function does not
//    know, and in the kanban there are three tinted layers stacked.
//
// The fix hands composition to CSS. The background mixes the color with `--card` and the
// text mixes the same color with `--card-foreground`. Since those two tokens
// invert between themes, the text lands on the readable side by itself, without detecting
// the theme, without reading the DOM, and working on SSR.
//
// The percentages were calibrated by measuring the real contrast in the browser for 20
// colors (the `getNextDropdownOptionColor` palette, the Kanban template ones and extremes like
// #ffffff, #000000 and grays) in both themes. Worst case: 7.67:1 in light and 5.69:1
// in dark. `chip-color.test.ts` locks that against regression.
import type React from 'react'

export type Rgb = { r: number; g: number; b: number }

/** % of the color in the background. The rest comes from `--card`. */
const TINT_BACKGROUND = 20
/** More saturated variant, where the chip needs to compete with its surroundings. */
const TINT_BACKGROUND_STRONG = 28
/** % of the color in the text. The rest comes from `--card-foreground`, which inverts per theme. */
const TINT_FOREGROUND = 35
/** Opaque border: same hue, no alpha, visible in both themes. */
const TINT_BORDER = 45

/** Minimum contrast for normal text (WCAG 2.1 AA). */
export const MIN_CONTRAST_AA = 4.5

const HEX_LONG = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i
const HEX_SHORT = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i

export function hexToRgb(hex: string): Rgb | null {
  const value = hex.trim()

  // The regex groups are required: if it matched, all three exist. The
  // check only makes that explicit for `noUncheckedIndexedAccess`.
  const [, longR, longG, longB] = HEX_LONG.exec(value) ?? []
  if (longR && longG && longB) {
    return {
      r: parseInt(longR, 16),
      g: parseInt(longG, 16),
      b: parseInt(longB, 16),
    }
  }

  // #abc is valid hex and shows up in hand-typed colors; before it was silently
  // rejected and the chip lost its color.
  const [, shortR, shortG, shortB] = HEX_SHORT.exec(value) ?? []
  if (shortR && shortG && shortB) {
    return {
      r: parseInt(shortR + shortR, 16),
      g: parseInt(shortG + shortG, 16),
      b: parseInt(shortB + shortB, 16),
    }
  }

  return null
}

/** WCAG relative luminance (sRGB linearization), not the NTSC weighted average. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (raw: number): number => {
    const v = raw / 255
    if (v <= 0.03928) return v / 12.92
    return Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** WCAG contrast ratio between two opaque colors. Goes from 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return (lighter + 0.05) / (darker + 0.05)
}

function normalizeHex(color: string): string | null {
  const rgb = hexToRgb(color)
  if (!rgb) return null
  const hex = (n: number): string => n.toString(16).padStart(2, '0')
  return `#${hex(rgb.r)}${hex(rgb.g)}${hex(rgb.b)}`
}

function mix(color: string, percent: number, token: string): string {
  return `color-mix(in oklab, ${color} ${percent}%, var(${token}))`
}

type ToneOptions = {
  /** % of the color in the background. Default: `TINT_BACKGROUND`. */
  background?: number
  fontWeight?: React.CSSProperties['fontWeight']
}

/**
 * Inline style of a colored chip, with guaranteed contrast in both themes.
 * Returns `undefined` for a missing or invalid color, keeping the consumer's
 * `text-muted-foreground` fallback.
 */
export function toneStyle(
  color?: string | null,
  options: ToneOptions = {},
): React.CSSProperties | undefined {
  if (!color) return undefined
  const hex = normalizeHex(color)
  if (!hex) return undefined

  const style: React.CSSProperties = {
    color: mix(hex, TINT_FOREGROUND, '--card-foreground'),
    backgroundColor: mix(hex, options.background ?? TINT_BACKGROUND, '--card'),
    borderColor: mix(hex, TINT_BORDER, '--card'),
  }
  if (options.fontWeight) style.fontWeight = options.fontWeight
  return style
}

export function badgeStyleFromColor(
  color?: string | null,
): React.CSSProperties | undefined {
  return toneStyle(color, { fontWeight: 500 })
}

export function getDropdownContrastStyle(
  color?: string | null,
): React.CSSProperties | undefined {
  return toneStyle(color, {
    background: TINT_BACKGROUND_STRONG,
    fontWeight: 600,
  })
}

/**
 * The same tone exposed as CSS variables, for where the inline style gets in the way:
 * `ComboboxItem` needs `data-highlighted` to beat the tint, and a class rule
 * never wins over an inline `style`. Passing the tone through a variable, the highlight
 * class gets the last word again.
 */
export function toneVars(
  color?: string | null,
  options: ToneOptions = {},
): React.CSSProperties | undefined {
  const tone = toneStyle(color, options)
  if (!tone) return undefined
  // Custom properties do not exist in `React.CSSProperties`; the boundary is
  // React's own typing, which accepts the key at runtime.
  const vars: Record<string, string | number | undefined> = {
    '--tone-fg': tone.color,
    '--tone-bg': tone.backgroundColor,
    '--tone-border': tone.borderColor,
  }
  return vars
}

const DROPDOWN_OPTION_COLORS = [
  '#2563eb',
  '#16a34a',
  '#dc2626',
  '#9333ea',
  '#ea580c',
  '#0891b2',
  '#be123c',
  '#4f46e5',
  '#65a30d',
  '#c2410c',
]

const DROPDOWN_OPTION_COLORS_FALLBACK = '#2563eb'

export function getNextDropdownOptionColor(index: number): string {
  // The caller passes the list size (>= 0), so the modulo always lands
  // inside the array; the first color would only cover a negative index or NaN.
  return (
    DROPDOWN_OPTION_COLORS[index % DROPDOWN_OPTION_COLORS.length] ??
    DROPDOWN_OPTION_COLORS_FALLBACK
  )
}
