// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { makeGroup, makeUser } from '#/lib/test-factories'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserShowResponse,
} from '@lowcodejs/shared'

import { UserView } from './user-view'

let workspaceSlug = ''

vi.mock('#/hooks/use-workspace-slug', () => ({
  useWorkspaceSlug: (): string => workspaceSlug,
}))

const registered = makeGroup({
  _id: 'g-reg',
  name: 'Registrado',
  slug: 'REGISTERED',
})
const reader = makeGroup({ _id: 'g-reader', name: 'Leitor', slug: 'leitor' })

function user(
  groups: Array<AdministratorUserGroupShowResponse>,
): AdministratorUserShowResponse {
  return makeUser({ group: registered, groups })
}

describe('UserView', () => {
  beforeEach(() => {
    workspaceSlug = ''
  })
  afterEach(cleanup)

  it('inside a workspace shows the membership groups, not the account group', () => {
    workspaceSlug = 'alpha'
    render(
      <UserView
        data={user([reader])}
        groups={[]}
      />,
    )

    expect(screen.getByText(m.users_user_view_workspace_groups())).toBeTruthy()
    expect(screen.getByText('Leitor')).toBeTruthy()
    expect(screen.queryByText('Registrado')).toBeNull()
    expect(screen.queryByText(m.users_user_view_additional_groups())).toBeNull()
  })

  it('on the installation shows the account group and the additional ones', () => {
    render(
      <UserView
        data={user([reader])}
        groups={[]}
      />,
    )

    expect(screen.getByText(m.common_group())).toBeTruthy()
    expect(screen.getByText('Registrado')).toBeTruthy()
    expect(screen.getByText(m.users_user_view_additional_groups())).toBeTruthy()
    expect(screen.getByText('Leitor')).toBeTruthy()
  })
})
