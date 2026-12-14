import { createFileRoute, redirect } from '@tanstack/react-router'

// The create form moved to `/users/new` (`_standards/frontend.md` §1.2). This
// route stays only so bookmarks and shared links to `/users/create` still land
// on it.
export const Route = createFileRoute('/_private/users/create/')({
  beforeLoad: ({ location }) => {
    throw redirect({ to: '/users/new', search: location.search, replace: true })
  },
})
