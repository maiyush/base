import { describe, expect, it } from 'vitest'

import {
  WORKSPACE_COOKIE,
  readWorkspaceSlugFromCookies,
} from '#/lib/workspace-cookie'

describe('readWorkspaceSlugFromCookies', () => {
  it('reads the decoded slug', () => {
    expect(
      readWorkspaceSlugFromCookies(`a=1; ${WORKSPACE_COOKIE}=meu%20ambiente`),
    ).toBe('meu ambiente')
  })

  it('a malformed cookie counts as missing, without bringing the request down', () => {
    expect(
      readWorkspaceSlugFromCookies(`${WORKSPACE_COOKIE}=quebrado%E0`),
    ).toBeNull()
  })
})
