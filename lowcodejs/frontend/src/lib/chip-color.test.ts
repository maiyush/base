import { describe, expect, it } from 'vitest'

import type { Rgb } from '#/lib/chip-color'
import {
  MIN_CONTRAST_AA,
  badgeStyleFromColor,
  contrastRatio,
  getDropdownContrastStyle,
  hexToRgb,
  relativeLuminance,
  toneStyle,
  toneVars,
} from '#/lib/chip-color'

// A valid color in these cases always produces a value; if one day it does not, the test
// falls here with a message, instead of a `!` becoming a TypeError further on.
function exigir<T>(amount: T | null | undefined): T {
  if (amount === null || amount === undefined) {
    throw new Error('esperava um valor para a cor do caso')
  }
  return amount
}

// ---------------------------------------------------------------------------
// The real contrast is produced by the browser's `color-mix(in oklab, ...)`.
// To be able to assert in CI that the text/background pair passes AA, we replicate the
// same oklab interpolation here. The fidelity of this replica is checked against
// samples measured in Chrome (see 'reproduces the browser color-mix').
// ---------------------------------------------------------------------------

function srgbToLinear(v: number): number {
  const c = v / 255
  if (c <= 0.04045) return c / 12.92
  return Math.pow((c + 0.055) / 1.055, 2.4)
}

function linearToSrgb(v: number): number {
  let c = 1.055 * Math.pow(v, 1 / 2.4) - 0.055
  if (v <= 0.0031308) c = v * 12.92
  return Math.max(0, Math.min(255, Math.round(c * 255)))
}

function rgbToOklab({ r, g, b }: Rgb): [number, number, number] {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function oklabToRgb([L, A, B]: [number, number, number]): Rgb {
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3)
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3)
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3)

  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

/** Equivalente a `color-mix(in oklab, a <percent>%, b)`. */
function mixOklab(a: Rgb, percent: number, b: Rgb): Rgb {
  const t = percent / 100
  const ca = rgbToOklab(a)
  const cb = rgbToOklab(b)
  return oklabToRgb([
    ca[0] * t + cb[0] * (1 - t),
    ca[1] * t + cb[1] * (1 - t),
    ca[2] * t + cb[2] * (1 - t),
  ])
}

// `styles.css` tokens, resolved from oklch to sRGB in Chrome. If the theme
// changes, these numbers change with it and the test warns.
const THEMES = {
  claro: {
    card: { r: 255, g: 255, b: 255 },
    foreground: { r: 9, g: 9, b: 11 },
  },
  escuro: {
    card: { r: 24, g: 24, b: 27 },
    foreground: { r: 250, g: 250, b: 250 },
  },
} as const

// Mirrors the `chip-color.ts` constants. If they change there, the test fails and forces
// recalibration, instead of letting contrast regress silently.
const TINT = { background: 20, backgroundStrong: 28, foreground: 35 }

function toneContrast(
  hex: string,
  theme: (typeof THEMES)[keyof typeof THEMES],
  backgroundPercent: number,
): number {
  const rgb = exigir(hexToRgb(hex))
  const bg = mixOklab(rgb, backgroundPercent, theme.card)
  const fg = mixOklab(rgb, TINT.foreground, theme.foreground)
  return contrastRatio(fg, bg)
}

const PALETA = [
  // default option palette (lib/chip-color.ts)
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
  // cores do template Kanban
  '#ef4444',
  '#f59e0b',
  '#22c55e',
  // extremes and degenerate cases the color picker allows
  '#ffffff',
  '#000000',
  '#808080',
  '#a3a3a3',
  '#facc15',
  '#84cc16',
  '#1e293b',
  '#f8fafc',
]

describe('hexToRgb', () => {
  it('reads 6-digit hex with and without #', () => {
    expect(hexToRgb('#ef4444')).toEqual({ r: 239, g: 68, b: 68 })
    expect(hexToRgb('ef4444')).toEqual({ r: 239, g: 68, b: 68 })
  })

  it('reads short 3-digit hex', () => {
    expect(hexToRgb('#abc')).toEqual({ r: 170, g: 187, b: 204 })
  })

  it('returns null for invalid input', () => {
    for (const v of ['', 'not-a-color', 'rgb(1,2,3)', '#12345', '#gggggg']) {
      expect(hexToRgb(v)).toBeNull()
    }
  })
})

describe('contrastRatio', () => {
  it('goes from 1 (identical) to 21 (black x white)', () => {
    expect(
      contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }),
    ).toBeCloseTo(21, 1)
    expect(
      contrastRatio({ r: 0, g: 0, b: 0 }, { r: 0, g: 0, b: 0 }),
    ).toBeCloseTo(1, 5)
  })

  it('uses WCAG luminance, not the NTSC average', () => {
    const verde = relativeLuminance({ r: 0, g: 255, b: 0 })
    const vermelho = relativeLuminance({ r: 255, g: 0, b: 0 })
    expect(verde).toBeGreaterThan(vermelho * 3)
  })
})

describe('oklab color-mix replica', () => {
  it('reproduces the browser color-mix', () => {
    // Samples measured in Chrome with the real styles.css tokens.
    const casos = [
      ['#ef4444', 20, THEMES.claro.card, { r: 255, g: 221, b: 217 }],
      ['#ef4444', 35, THEMES.claro.foreground, { r: 80, g: 32, b: 32 }],
      ['#22c55e', 20, THEMES.escuro.card, { r: 34, g: 54, b: 41 }],
      ['#22c55e', 35, THEMES.escuro.foreground, { r: 189, g: 233, b: 196 }],
    ] as const

    for (const [hex, pct, base, esperado] of casos) {
      const got = mixOklab(exigir(hexToRgb(hex)), pct, base)
      expect(Math.abs(got.r - esperado.r)).toBeLessThanOrEqual(2)
      expect(Math.abs(got.g - esperado.g)).toBeLessThanOrEqual(2)
      expect(Math.abs(got.b - esperado.b)).toBeLessThanOrEqual(2)
    }
  })
})

describe('tone contrast in both themes', () => {
  it.each(PALETA)('%s badge passes AA in both themes', (hex) => {
    for (const theme of Object.values(THEMES)) {
      expect(toneContrast(hex, theme, TINT.background)).toBeGreaterThanOrEqual(
        MIN_CONTRAST_AA,
      )
    }
  })

  it.each(PALETA)('%s dropdown passes AA in both themes', (hex) => {
    for (const theme of Object.values(THEMES)) {
      expect(
        toneContrast(hex, theme, TINT.backgroundStrong),
      ).toBeGreaterThanOrEqual(MIN_CONTRAST_AA)
    }
  })

  it('passes AA for 500 pseudo-random colors', () => {
    // LCG with a fixed seed: reproducible failure.
    let seed = 20260901
    const next = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }

    const reprovadas: Array<{ hex: string; tema: string; ratio: number }> = []
    for (let i = 0; i < 500; i++) {
      const hex =
        '#' +
        [0, 1, 2]
          .map(() =>
            Math.floor(next() * 256)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      for (const [name, theme] of Object.entries(THEMES)) {
        const ratio = toneContrast(hex, theme, TINT.background)
        if (ratio < MIN_CONTRAST_AA) {
          reprovadas.push({ hex, tema: name, ratio: +ratio.toFixed(2) })
        }
      }
    }
    expect(reprovadas).toEqual([])
  })

  it('regression: the previous formula failed in dark theme', () => {
    // Reproduces the old dark branch calculation (lightening the hue over an
    // rgba background of the same hue) for the case measured on the board.
    const rgb = exigir(hexToRgb('#ef4444'))
    const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
    const lightenFactor = Math.max(1.3, 2.2 - lum * 0.8)
    const oldText = {
      r: Math.min(255, Math.round(rgb.r * lightenFactor)),
      g: Math.min(255, Math.round(rgb.g * lightenFactor)),
      b: Math.min(255, Math.round(rgb.b * lightenFactor)),
    }
    const surface = THEMES.escuro.card
    const fundoAntigo = {
      r: rgb.r * 0.18 + surface.r * 0.82,
      g: rgb.g * 0.18 + surface.g * 0.82,
      b: rgb.b * 0.18 + surface.b * 0.82,
    }
    const before = contrastRatio(oldText, fundoAntigo)
    const after = toneContrast('#ef4444', THEMES.escuro, TINT.backgroundStrong)

    // The new formula must be strictly better, and pass.
    expect(after).toBeGreaterThan(before)
    expect(after).toBeGreaterThanOrEqual(MIN_CONTRAST_AA)
  })
})

describe('emitted style format', () => {
  it('delegates composition to CSS, without alpha and without reading the DOM', () => {
    const style = exigir(badgeStyleFromColor('#ef4444'))
    expect(style.backgroundColor).toBe(
      'color-mix(in oklab, #ef4444 20%, var(--card))',
    )
    expect(style.color).toBe(
      'color-mix(in oklab, #ef4444 35%, var(--card-foreground))',
    )
    // No rgba(): alpha over an unknown surface was the cause of the defect.
    expect(JSON.stringify(style)).not.toContain('rgba(')
  })

  it('works without document, which is the SSR case', () => {
    // The previous function read document.documentElement in render and, on the server,
    // always returned the light theme branch.
    expect(typeof document).toBe('undefined')
    expect(badgeStyleFromColor('#22c55e')).toBeDefined()
  })

  it('the dropdown variant saturates the background more', () => {
    expect(exigir(getDropdownContrastStyle('#ef4444')).backgroundColor).toBe(
      'color-mix(in oklab, #ef4444 28%, var(--card))',
    )
  })

  it('normalizes the color before emitting', () => {
    expect(exigir(badgeStyleFromColor('EF4444')).backgroundColor).toContain(
      '#ef4444',
    )
    expect(exigir(badgeStyleFromColor('#abc')).backgroundColor).toContain(
      '#aabbcc',
    )
  })

  it('returns undefined for a missing or invalid color', () => {
    for (const v of [null, undefined, '', 'not-a-color']) {
      expect(toneStyle(v)).toBeUndefined()
      expect(badgeStyleFromColor(v)).toBeUndefined()
      expect(getDropdownContrastStyle(v)).toBeUndefined()
      expect(toneVars(v)).toBeUndefined()
    }
  })

  it('toneVars exposes the same tone as CSS variables', () => {
    const tone = exigir(toneStyle('#22c55e'))
    const vars: Record<string, unknown> = { ...toneVars('#22c55e') }
    expect(vars['--tone-fg']).toBe(tone.color)
    expect(vars['--tone-bg']).toBe(tone.backgroundColor)
    expect(vars['--tone-border']).toBe(tone.borderColor)
  })
})
