import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { requireTableAction } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { isFieldEditable, loadField } from './-field'
import { validateFieldDetailSearch } from './-search'
import { FieldDetailSkeleton } from '../../-components/field-detail-skeleton'

export const Route = createFileRoute(
  '/_private/tables/$slug/field/$fieldId/edit',
)({
  staticData: { focus: true },
  validateSearch: validateFieldDetailSearch,
  pendingComponent: FieldDetailSkeleton,
  loaderDeps: ({ search }) => ({ group: search.group }),
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'UPDATE_FIELD'),
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params, deps }) => {
    const field = await loadField({
      queryClient: context.queryClient,
      slug: params.slug,
      fieldId: params.fieldId,
      group: deps.group,
    })

    // The detail hides "Editar" for a trashed or preset-locked field, so
    // the edit URL of one falls back to the detail.
    if (!isFieldEditable(field)) {
      throw redirect({
        to: '/tables/$slug/field/$fieldId',
        params,
        search: { group: deps.group },
        replace: true,
      })
    }

    return field
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.fields_edit_page_title({
          name: loaderData?.name ?? m.fields_edit_page_title_fallback(),
        }),
      },
    ),
})
