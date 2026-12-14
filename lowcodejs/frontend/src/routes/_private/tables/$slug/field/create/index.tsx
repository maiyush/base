import { createFileRoute, redirect } from '@tanstack/react-router'

// The field create form moved to `/tables/$slug/field/new`
// (`_standards/frontend.md` §1.2). This route stays only so bookmarks and
// shared links to `.../field/create` (with `?field-type=` and `?group=`) still
// land on it.
export const Route = createFileRoute('/_private/tables/$slug/field/create/')({
  beforeLoad: ({ location, params }) => {
    throw redirect({
      to: '/tables/$slug/field/new',
      params,
      search: location.search,
      replace: true,
    })
  },
})
