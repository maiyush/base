import { createFileRoute } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { requireTableAction } from '#/lib/menu/require-area'

import { loadField } from './-field'
import { validateFieldDetailSearch } from './-search'
import { FieldDetailSkeleton } from '../../-components/field-detail-skeleton'

export const Route = createFileRoute('/_private/tables/$slug/field/$fieldId/')({
  staticData: { focus: true },
  validateSearch: validateFieldDetailSearch,
  pendingComponent: FieldDetailSkeleton,
  loaderDeps: ({ search }) => ({ group: search.group }),
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'UPDATE_FIELD'),
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params, deps }) => {
    await loadField({
      queryClient: context.queryClient,
      slug: params.slug,
      fieldId: params.fieldId,
      group: deps.group,
    })
  },
})
