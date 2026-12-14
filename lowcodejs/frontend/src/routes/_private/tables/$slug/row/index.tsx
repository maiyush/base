import { createFileRoute, redirect } from '@tanstack/react-router'

import { legacyRowTarget } from './-search'

/**
 * The old record URL, `/tables/<slug>/row?_id=<id>&mode=view|edit` (and with
 * no `_id`, the create form). Shared links, e-mails and the friendly-slug
 * links of older versions still carry it, so it only redirects to the record
 * URLs (`row/new`, `row/$rowId`, `row/$rowId/edit`), keeping every other
 * search param.
 */
export const Route = createFileRoute('/_private/tables/$slug/row/')({
  beforeLoad: ({ location, params }) => {
    const target = legacyRowTarget(location.search)

    if (!target.rowId) {
      throw redirect({
        to: '/tables/$slug/row/new',
        params,
        search: target.search,
        replace: true,
      })
    }

    if (target.mode === 'edit') {
      throw redirect({
        to: '/tables/$slug/row/$rowId/edit',
        params: { slug: params.slug, rowId: target.rowId },
        search: target.search,
        replace: true,
      })
    }

    // `?mode=view` was the explicit reading: it kept even the creator's own
    // draft on the detail, instead of reopening its form.
    throw redirect({
      to: '/tables/$slug/row/$rowId',
      params: { slug: params.slug, rowId: target.rowId },
      search: target.search,
      state: { rowView: target.mode === 'view' },
      replace: true,
    })
  },
})
