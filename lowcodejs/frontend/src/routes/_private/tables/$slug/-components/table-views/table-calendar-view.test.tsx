import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import type { TableAction } from '#/lib/table-access'
import { makeField, makeTable } from '#/lib/test-factories'

import { TableCalendarView } from './table-calendar-view'

/**
 * F9-07: the calendar did not read the table permission and offered "Novo
 * agendamento" (and edit/delete in the dialog) to whoever the API rejects. The test
 * swaps only the edges (router, cache, mutations, permission) and draws the
 * real view.
 */
const allowed = new Set<TableAction>()

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: (): { navigate: () => Promise<void> } => ({
    navigate: (): Promise<void> => Promise.resolve(),
  }),
}))

vi.mock('#/hooks/use-mobile', () => ({ useIsMobile: (): boolean => false }))

vi.mock('#/hooks/use-table-permission', () => ({
  useTablePermission: (): { can: (action: TableAction) => boolean } => ({
    can: (action: TableAction): boolean => allowed.has(action),
  }),
}))

vi.mock('#/integrations/tanstack-query/mutations/row', () => {
  const mutation = (): { status: string } => ({ status: 'idle' })
  return {
    useTableRowCreateMutation: mutation,
    useTableRowDeleteMutation: mutation,
    useTableRowUpdateMutation: mutation,
  }
})

vi.mock('../../-use-row-list-cache', () => ({
  useRowListCache: (): object => ({}),
}))

vi.mock('../../-use-deep-link-row', () => ({
  useDeepLinkRow: (): void => undefined,
}))

const headers = [
  makeField({ _id: 'f-titulo', slug: 'titulo', type: FIELD_TYPE.TEXT_SHORT }),
  makeField({ _id: 'f-inicio', slug: 'data-inicio', type: FIELD_TYPE.DATE }),
  makeField({ _id: 'f-fim', slug: 'data-termino', type: FIELD_TYPE.DATE }),
]
const table = makeTable({ slug: 'agenda', fields: headers })

function render(): string {
  return renderToStaticMarkup(
    <TableCalendarView
      data={[]}
      headers={headers}
      tableSlug="agenda"
      table={table}
      listParams={{}}
    />,
  )
}

describe('TableCalendarView', () => {
  it('without CREATE_ROW it does not offer "Novo agendamento"', () => {
    allowed.clear()

    expect(render()).not.toContain('Novo agendamento')
  })

  it('with CREATE_ROW it offers "Novo agendamento"', () => {
    allowed.clear()
    allowed.add('CREATE_ROW')

    expect(render()).toContain('Novo agendamento')
  })
})
