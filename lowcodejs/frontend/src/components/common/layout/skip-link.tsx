import { m } from '#/paraglide/messages.js'

/** Id of the landmark the skip link jumps to; every shell puts it on its `<main>`. */
export const MAIN_CONTENT_ID = 'main'

/**
 * First focusable element of a shell: keyboard and screen reader users jump
 * over the sidebar and the header straight to the page content
 * (frontend.md §10.4). Hidden until it receives focus.
 */
export function SkipLink(): React.JSX.Element {
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      data-slot="skip-link"
      className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-tooltip focus-visible:rounded-lg focus-visible:bg-background focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:text-foreground focus-visible:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {m.layout_skip_link_skip_content()}
    </a>
  )
}
