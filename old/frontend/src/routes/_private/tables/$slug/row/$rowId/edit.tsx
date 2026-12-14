import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { NotFoundPage } from '#/components/common/not-found-page'
import { rowPreviewHead } from '#/lib/row-preview'

import { loadRowRoute } from '../-loader'

// The guard is the screen's, as on the detail: a public table may open the
// edit of its records to the visitor (`UPDATE_ROW` by binding), and the form
// answers "Acesso negado" itself without it (`row-auto-save-form.tsx`).
export const Route = createFileRoute('/_private/tables/$slug/row/$rowId/edit')({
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
