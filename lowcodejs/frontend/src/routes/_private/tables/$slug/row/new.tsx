import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { rowPreviewHead } from '#/lib/row-preview'

import { loadRowRoute } from './-loader'
import { validateRowNewSearch } from './-search'

export const Route = createFileRoute('/_private/tables/$slug/row/new')({
  pendingComponent: () => <FormShellSkeleton fields={6} />,
  staticData: { focus: true },
  validateSearch: validateRowNewSearch,
  loader: ({ context, params }) =>
    loadRowRoute({ queryClient: context.queryClient, slug: params.slug }),
  head: ({ loaderData, matches, params }) =>
    rowPreviewHead({ matches }, loaderData?.preview, params.slug),
})
