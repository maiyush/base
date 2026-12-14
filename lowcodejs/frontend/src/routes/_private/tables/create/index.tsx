import { createFileRoute, redirect } from '@tanstack/react-router'

// The blank table form moved under the creation choice, to `/tables/new/blank`
// (`_standards/frontend.md` §1.2): `/tables/new` already is the screen that
// picks how to create a table. This route stays only so bookmarks and shared
// links to `/tables/create` still land on the form.
export const Route = createFileRoute('/_private/tables/create/')({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: '/tables/new/blank',
      search: location.search,
      replace: true,
    })
  },
})
