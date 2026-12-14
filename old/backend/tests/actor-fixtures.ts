import type { Actor } from '@lowcodejs/shared'

/**
 * The `actor` the authentication middleware would leave on the request, so the
 * use-case spec builds the payload without going through the token.
 */
export function actorOf(id: string, overrides: Partial<Actor> = {}): Actor {
  return {
    id,
    email: 'actor@lowcodejs.test',
    roles: ['REGISTERED'],
    locale: 'pt-BR',
    ...overrides,
  }
}
