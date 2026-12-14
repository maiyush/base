import { createFileRoute, redirect } from '@tanstack/react-router'

// The create form moved to `/menus/new` (`_standards/frontend.md` §1.2). This
// route stays only so bookmarks and shared links to `/menus/create` still land
// on it.
export const Route = createFileRoute('/_private/menus/create/')({
  beforeLoad: ({ location }) => {
    throw redirect({ to: '/menus/new', search: location.search, replace: true })
  },
})
