import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { NotFoundPage } from '#/components/common/not-found-page'
import { rowPreviewHead } from '#/lib/row-preview'

import { loadRowRoute } from '../-loader'

// No route guard: a public table opens its records to the visitor, and the
// screen answers 401/403/404 itself (`row-gate.tsx`).
export const Route = createFileRoute('/_private/tables/$slug/row/$rowId/')({
  pendingComponent: () => <FormShellSkeleton fields={6} />,
  staticData: { focus: true },
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) =>
    loadRowRoute({
      queryClient: context.queryClient,
      slug: params.slug,
      rowId: params.rowId,
    }),
  head: ({ loaderData, matches, params }) =>
    rowPreviewHead({ matches }, loaderData?.preview, params.slug),
})
