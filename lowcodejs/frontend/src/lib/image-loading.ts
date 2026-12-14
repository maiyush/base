/**
 * How an `<img>` loads, decided by where it sits on the screen
 * (frontend.md §9.6): the LCP candidate is fetched first and never lazy; what
 * is visible on arrival (logo, menu icon) loads eagerly at normal priority;
 * everything that can sit below the fold (uploads, list cells, attachments)
 * waits until it gets near the viewport.
 */
export const IMAGE_LOADING = {
  lcp: { loading: 'eager', fetchPriority: 'high', decoding: 'async' },
  top: { loading: 'eager', fetchPriority: 'auto', decoding: 'async' },
  fold: { loading: 'lazy', fetchPriority: 'auto', decoding: 'async' },
} as const satisfies Record<
  string,
  Pick<React.ComponentProps<'img'>, 'loading' | 'fetchPriority' | 'decoding'>
>
