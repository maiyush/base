import type * as React from 'react'

import { IMAGE_LOADING } from '#/lib/image-loading'
import type { Merge } from '@lowcodejs/shared'

type PictureProps = Merge<
  Omit<React.ComponentProps<'img'>, 'loading' | 'fetchPriority' | 'decoding'>,
  {
    /** Empty only for a decorative image, which then also takes `aria-hidden`. */
    readonly alt: string
    /** Intrinsic size: reserves the box before the file arrives (no layout shift). */
    readonly width: number
    readonly height: number
    /** Where the image sits on arrival; decides how it loads. */
    readonly position: keyof typeof IMAGE_LOADING
  }
>

/**
 * An `<img>` that always carries its size, its text alternative and the
 * loading strategy of its place on the screen (frontend.md §9.6).
 */
export function Picture({
  position,
  alt,
  ...props
}: PictureProps): React.JSX.Element {
  return (
    <img
      data-slot="picture"
      alt={alt}
      {...IMAGE_LOADING[position]}
      {...props}
    />
  )
}
