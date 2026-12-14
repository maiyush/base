import { beforeEach, describe, expect, it, vi } from 'vitest'

import { request } from '#/integrations/tanstack-query/http'

import { fetchRowPreview, rowPreviewHead } from './row-preview'
import { WORKSPACE_HEADER } from './workspace-cookie'

vi.mock('#/integrations/tanstack-query/http', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  request: vi.fn(),
}))

const requestMock = vi.mocked(request)

describe('fetchRowPreview', () => {
  beforeEach(() => {
    requestMock.mockReset()
  })

  it('asks nothing without a row id or slug', async () => {
    expect(await fetchRowPreview({ tableSlug: 'tasks' })).toBeNull()
    expect(requestMock).not.toHaveBeenCalled()
  })

  it('asks the preview route with the row id and the workspace header', async () => {
    requestMock.mockResolvedValue({ title: 'Task 1', table: 'Tasks' })

    const preview = await fetchRowPreview({
      tableSlug: 'my tasks',
      rowId: 'r1',
      workspace: 'acme',
    })

    expect(preview).toEqual({ title: 'Task 1', table: 'Tasks' })
    expect(requestMock).toHaveBeenCalledWith(
      '/tables/my%20tasks/rows/preview?_id=r1',
      { headers: { [WORKSPACE_HEADER]: 'acme' } },
    )
  })

  it('sends no header when the workspace comes from the cookie', async () => {
    requestMock.mockResolvedValue({ title: null, table: 'Tasks' })

    await fetchRowPreview({ tableSlug: 'tasks', rowSlug: 'first' })

    expect(requestMock).toHaveBeenCalledWith(
      '/tables/tasks/rows/preview?rowSlug=first',
      { headers: undefined },
    )
  })

  it('turns a failed request into no preview', async () => {
    requestMock.mockRejectedValue(new Error('404'))

    expect(
      await fetchRowPreview({ tableSlug: 'tasks', rowId: 'missing' }),
    ).toBeNull()
  })
})

describe('rowPreviewHead', () => {
  const ctx = {
    matches: [
      {
        loaderData: {
          systemName: 'Acme',
          systemDescription: 'Portal',
        },
      },
    ],
  }

  it('titles the page by the row and describes it by the table', () => {
    const head = rowPreviewHead(ctx, { title: 'Task 1', table: 'Tasks' })

    expect(head.meta).toContainEqual({ title: 'Task 1 - Acme' })
    expect(head.meta).toContainEqual({
      name: 'description',
      content: 'Tasks · Portal',
    })
  })

  it('uses the table name when the row has no title', () => {
    const head = rowPreviewHead(ctx, { title: null, table: 'Tasks' })

    expect(head.meta).toContainEqual({ title: 'Tasks - Acme' })
  })

  it('falls back to a generic title without a preview', () => {
    const head = rowPreviewHead(ctx, null)

    expect(head.meta).toContainEqual({ title: 'Registro - Acme' })
  })

  it('adds the table → record breadcrumb when the slug is known', () => {
    const head = rowPreviewHead(
      {
        matches: [
          { loaderData: { systemName: 'Acme', appUrl: 'https://a.com' } },
          { pathname: '/tables/tasks/row', search: { _id: 'r1' } },
        ],
      },
      { title: 'Task 1', table: 'Tasks' },
      'tasks',
    )

    expect(head.scripts?.[0]?.children).toContain('https://a.com/tables/tasks')
    expect(head.scripts?.[0]?.children).toContain('Task 1')
  })
})
