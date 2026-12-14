import { describe, expect, it } from 'vitest'

import ChatSocketService from '#services/chat-socket/chat-socket.service'
import { fromContainer } from '#tests/di-fixtures'

const subject = fromContainer<ChatSocketService>(ChatSocketService)

/**
 * The session token went in the `X-Access-Token` header to the Setting `MCP_SERVER_URL`,
 * which whoever has MANAGE_SETTINGS edits through the Settings screen:
 * pointing to their own host harvested the JWT of every user who opened the chat.
 */
describe('mcpSessionForwardAllowed', () => {
  const trusted = 'http://mcp:3000/mcp'

  it('allows the environment MCP server', () => {
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:3000/mcp', trusted),
    ).toBe(true)
  })

  it('allows another path on the same host', () => {
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:3000/outro', trusted),
    ).toBe(true)
  })

  it('refuses an outside host, even if the path matches', () => {
    expect(
      subject().mcpSessionForwardAllowed(
        'http://atacante.example/mcp',
        trusted,
      ),
    ).toBe(false)
  })

  // The host includes the port: `mcp:3000` and `mcp:4000` are different targets.
  it('refuses a different port with the same name', () => {
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:4000/mcp', trusted),
    ).toBe(false)
  })

  it('refuses a subdomain that only ends with the trusted host', () => {
    expect(
      subject().mcpSessionForwardAllowed(
        'http://mcp:3000.atacante.example/mcp',
        trusted,
      ),
    ).toBe(false)
  })

  // Without MCP_SERVER_URL in the environment there is no trusted host: fail closed.
  it('refuses everything when the environment does not configure the MCP', () => {
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:3000/mcp', null),
    ).toBe(false)
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:3000/mcp', '  '),
    ).toBe(false)
  })

  it('refuses when either of the two URLs is not a URL', () => {
    expect(subject().mcpSessionForwardAllowed('nao-e-url', trusted)).toBe(false)
    expect(
      subject().mcpSessionForwardAllowed('http://mcp:3000/mcp', 'nao-e-url'),
    ).toBe(false)
  })

  // Only host:port was compared, so an `http://` URL in the Setting
  // matched the `https://` one in the env and the JWT went out in clear.
  it('refuses a scheme downgrade on the same host', () => {
    expect(
      subject().mcpSessionForwardAllowed(
        'http://mcp.example.com/mcp',
        'https://mcp.example.com/mcp',
      ),
    ).toBe(false)
    expect(
      subject().mcpSessionForwardAllowed(
        'https://mcp.example.com/outro',
        'https://mcp.example.com/mcp',
      ),
    ).toBe(true)
  })
})
