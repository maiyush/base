import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * The address the backend saves on the Form type menu
 * (`menu.service.ts` and the menus import). The create form lives at
 * `/tables/$slug/row/new` (`_standards/frontend.md` §1.2); without this route the
 * menu item opened "Página não encontrada".
 */
export const Route = createFileRoute('/_private/tables/$slug/row/create/')({
  beforeLoad: ({ location, params }) => {
    throw redirect({
      to: '/tables/$slug/row/new',
      params,
      search: location.search,
      replace: true,
    })
  },
})
