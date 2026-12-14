import {
  createFileRoute,
  notFound,
  stripSearchParams,
} from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { getSessionUser } from '#/integrations/tanstack-query/queries/user'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { TableSkeleton } from './-components/table-views'
import { validateTableRowsSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/tables/$slug/')({
  staticData: { focus: true },
  validateSearch: validateTableRowsSearch,
  pendingComponent: () => <TableSkeleton />,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params }) => {
    const isAuthenticated = Boolean(getSessionUser(context.queryClient))
    if (!isAuthenticated) return { tableName: undefined }

    // Only the table and the setting, never the rows: the rows prefetch depended on the
    // table style (which has not arrived yet), so it produced a queryKey different from
    // the component one and the result was always discarded.
    //
    // **The `await` is the point.** The rows queryKey is built in `index.lazy.tsx`
    // from `table.style` and `Setting.PAGINATION_PER_PAGE`; without waiting for
    // them the component mounted with both `undefined` and the key changed on each
    // arrival — three keys, three identical requests per navigation (on KANBAN the
    // backend resets the `limit`, so not even the log told them apart).
    //
    // `query()`, not `prefetchQuery`: the first propagates the error.
    // But not raw: the backend message is technical ("Permissão negada.
    // Necessário: VIEW_TABLE") and the "Algo deu errado" screen showed it as it
    // came. 404 becomes the "not found" screen (and on SSR stops being 500); the
    // API also answers it for a private table the account reaches by no
    // action (uniform 404, `backend.md` §4.6). 403 (the table is seen, the action
    // is not) is left to the component, which draws "Acesso negado" through the rows
    // query. The rest goes up to `defaultErrorComponent`.
    async function loadTable(): Promise<
      WorkspaceTableShowResponse | undefined
    > {
      try {
        return await loadOrNotFound(
          context.queryClient.query({
            ...tableQueryOptions(params.slug),
            staleTime: 'static',
          }),
        )
      } catch (error) {
        if (HTTPError.hasStatus(error, HTTPStatus.FORBIDDEN)) {
          return undefined
        }
        throw error
      }
    }

    const [found] = await Promise.all([
      loadTable(),
      context.queryClient.query({
        ...settingQueryOptions(),
        staleTime: 'static',
      }),
    ])

    // A trashed table only reaches whoever administers it (so the detail shows
    // "Restaurar"), and its rows do not exist for the API: its data view
    // is "not found", not a list with a load error.
    if (found?.trashed) throw notFound()

    return { tableName: found?.name }
  },
  // The table name in the tab title: "Tabela" was the same for all of them.
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      { title: loaderData?.tableName || m.menus_type_table() },
    ),
})
