import type { ClassValue } from 'clsx'
import { clsx } from 'clsx'
import type React from 'react'
import { extendTailwindMerge } from 'tailwind-merge'

import type { Merge } from '@lowcodejs/shared'

/**
 * `style` with a CSS variable (`--name`), which `React.CSSProperties` does not
 * accept on its own.
 */
export type CSSVariables = Merge<
  React.CSSProperties,
  Record<`--${string}`, string | number | undefined>
>

/**
 * The font sizes of the `@theme` in `styles.css`. Without them tailwind-merge
 * reads `text-meta` as a text color, and `cn('text-muted-foreground',
 * 'text-meta')` would drop the color. The z-index layers likewise: without
 * them `cn('z-raised', 'z-modal')` would keep both.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['glyph', 'meta', 'caption', 'body-sm'],
      // the viewport sizes of the `@theme` (`h-dialog`, `max-w-dialog-wide`)
      spacing: ['page-state', 'dialog', 'panel', 'panel-lg'],
      container: ['dialog-wide', 'dialog-full'],
    },
    classGroups: {
      z: [
        {
          z: [
            'cover',
            'raised',
            'lifted',
            'dropdown',
            'sticky',
            'overlay',
            'modal',
            'toast',
            'tooltip',
          ],
        },
      ],
    },
  },
})

/**
 * The shadcn `cn` (`components.json` points `aliases.utils` here). Only it:
 * a domain function lives in its topic file in `lib/`.
 */
export function cn(...inputs: Array<ClassValue>): string {
  return twMerge(clsx(inputs))
}
