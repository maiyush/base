// @vitest-environment jsdom
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { NotFoundPage } from './not-found-page'

describe('NotFoundPage', () => {
  // A navigation is a link for the screen reader, not a button: the Base UI
  // `Button` that draws it puts `role="button"` on the `<a>` unless undone.
  it('offers "Voltar ao início" as a link to the home page', async () => {
    const root = createRootRoute({ component: NotFoundPage })
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ['/missing'] }),
    })

    render(<RouterProvider router={router} />)

    const back = await screen.findByRole('link', { name: 'Voltar ao início' })
    expect(back.getAttribute('href')).toBe('/')
    expect(
      screen.queryByRole('button', { name: 'Voltar ao início' }),
    ).toBeNull()
  })
})
