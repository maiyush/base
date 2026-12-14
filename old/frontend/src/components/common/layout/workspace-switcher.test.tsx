// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '#/components/ui/sidebar'

import { WorkspaceSwitcher } from './workspace-switcher'

type TestWorkspace = {
  readonly _id: string
  readonly name: string
  readonly slug: string
}

const { workspace } = vi.hoisted(() => ({
  workspace: { _id: 'w1', name: 'Comercial', slug: 'comercial' },
}))

vi.mock('#/hooks/use-session', () => ({
  useSession: (): { user: null; isAuthenticated: boolean } => ({
    user: null,
    isAuthenticated: true,
  }),
}))

vi.mock('#/hooks/use-workspace-slug', () => ({
  useActiveWorkspace: (): TestWorkspace => workspace,
}))

vi.mock('#/hooks/use-workspace-switch', () => ({
  useWorkspaceSwitch: (): {
    switchWorkspace: () => void
    isSwitching: boolean
  } => ({ switchWorkspace: vi.fn(), isSwitching: false }),
}))

vi.mock('#/lib/workspace-cookie', () => ({
  consumeWorkspaceEnteredByLink: (): null => null,
}))

vi.mock('#/integrations/tanstack-query/queries/workspace', () => ({
  workspacesQueryOptions: (): {
    queryKey: Array<string>
    queryFn: () => Array<TestWorkspace>
  } => ({
    queryKey: ['workspaces-test'],
    queryFn: (): Array<TestWorkspace> => [workspace],
  }),
}))

describe('WorkspaceSwitcher', () => {
  it('keeps an accessible name on the collapsed icon rail', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <SidebarProvider collapsed>
          <WorkspaceSwitcher />
        </SidebarProvider>
      </QueryClientProvider>,
    )

    expect(
      await screen.findByRole('button', {
        name: 'Trocar ambiente: Comercial comercial',
      }),
    ).toBeTruthy()
  })
})
