import { createFileRoute, notFound } from '@tanstack/react-router'

import { fetchRowPreview, rowPreviewHead } from '#/lib/row-preview'

// Static sibling segments under $slug (row, detail, edit, field, methods) take
// precedence over this dynamic segment, but we guard anyway so as to
// never treat a reserved route as a record slug.
const RESERVED_SEGMENTS = new Set(['row', 'detail', 'edit', 'field', 'methods'])

export const Route = createFileRoute('/_private/tables/$slug/$rowSlug/')({
  staticData: { focus: true },
  beforeLoad: ({ params }) => {
    if (RESERVED_SEGMENTS.has(params.rowSlug)) throw notFound()
  },

  /**
   * The preview (title + table) for the shared link `<title>`/`og:title`,
   * through the route without a visibility guard: the crawler does not run the
   * component redirect and is anonymous.
   */
  loader: async ({ params }) => ({
    preview: await fetchRowPreview({
      tableSlug: params.slug,
      rowSlug: params.rowSlug,
    }),
  }),

  head: ({ loaderData, matches, params }) =>
    rowPreviewHead({ matches }, loaderData?.preview, params.slug),
})
