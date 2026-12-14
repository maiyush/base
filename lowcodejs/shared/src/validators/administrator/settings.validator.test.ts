import { describe, expect, it } from 'vitest'

import { AdministratorSettingUpdateValidator } from './settings.validator.js'

describe('settings validator', () => {
  it('accepts a local MCP address without TLD', () => {
    expect(
      AdministratorSettingUpdateValidator.parse({
        MCP_SERVER_URL: 'http://mcp:3001',
      }),
    ).toEqual({ MCP_SERVER_URL: 'http://mcp:3001' })
  })

  it('refuses a logo URL with an executable scheme', () => {
    expect(() =>
      AdministratorSettingUpdateValidator.parse({
        LOGO_SMALL_URL: 'javascript:alert(1)',
      }),
    ).toThrow()
  })

  it('refuses an audit action that is not toggleable', () => {
    expect(() =>
      AdministratorSettingUpdateValidator.parse({
        AUDIT_LOG_ACTIONS: ['AI_CALL'],
      }),
    ).toThrow()
  })
})
