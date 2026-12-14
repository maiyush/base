import type { IconProps } from '@phosphor-icons/react'

/**
 * Defaults for every Phosphor icon, given once by the `IconContext.Provider`
 * in `__root.tsx`. The provider value replaces the library default instead of
 * merging with it, so `size`, `weight`, `color` and `mirrored` repeat the
 * library values: without `size` the `<svg>` loses `width`/`height`. Icons are
 * decorative by default; the rare icon that carries meaning alone opts out with
 * `aria-hidden={false}`, `role="img"` and an `aria-label`
 * (_doc-lib/phosphor.md#react#context, frontend.md §10.2).
 */
export const ICON_DEFAULTS = {
  color: 'currentColor',
  size: '1em',
  weight: 'regular',
  mirrored: false,
  'aria-hidden': true,
} as const satisfies IconProps
