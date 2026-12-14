import { createFileRoute, redirect } from '@tanstack/react-router'

// The create form moved to `/groups/new` (`_standards/frontend.md` §1.2). This
// route stays only so bookmarks and shared links to `/groups/create` still land
// on it.
export const Route = createFileRoute('/_private/groups/create/')({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: '/groups/new',
      search: location.search,
      replace: true,
    })
  },
})
