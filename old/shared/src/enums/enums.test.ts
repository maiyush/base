import { describe, expect, it } from 'vitest'

import * as shared from '../index.js'

// The vocabulary both sides import from here: removing an enum from the package
// silently breaks the frontend at bundle runtime, so the list is enforced.
const ENUMS = [
  'AI_LLM_PROVIDER',
  'AREA_CAPABILITY',
  'CHAT_EVENT',
  'CHAT_TOOL_DECISION',
  'EXTENSION_TYPE',
  'FIELD_FORMAT',
  'FIELD_TYPE',
  'FIELD_VALIDATION',
  'JWT_TYPE',
  'LOGGER_ACTION_TYPE',
  'LOGGER_OBJECT_TYPE',
  'MENU_ITEM_TYPE',
  'NOTIFICATION_EVENT',
  'NOTIFICATION_TYPE',
  'PERMISSION_TARGET',
  'REACTION_TYPE',
  'RELATIONSHIP_ON_DELETE',
  'RELATIONSHIP_SIDE',
  'ROLE',
  'ROW_STATUS',
  'SCHEMA_TYPE',
  'TABLE_PERMISSION',
  'TABLE_PROFILE',
  'TABLE_STYLE',
  'TABLE_TYPE',
  'TOKEN_STATUS',
  'USER_STATUS',
] as const

describe('package enums', () => {
  it('exports each shared enum', () => {
    const missing = ENUMS.filter((name) => !Object.keys(shared).includes(name))
    expect(missing).toEqual([])
  })

  it.each(ENUMS)('%s has only string values, without repeats', (name) => {
    const values = Object.values(shared[name])
    expect(values.every((value) => typeof value === 'string')).toBe(true)
    expect(new Set(values).size).toBe(values.length)
  })
})
