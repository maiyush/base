// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  clearAccountStore,
  migrateLegacyKeys,
  readStoredJson,
  readStoredText,
  removeStored,
  storeKey,
  storedFamilyKeys,
  storedKeys,
  writeStoredJson,
  writeStoredText,
} from './local-store'

function isNumberList(value: unknown): value is Array<number> {
  return Array.isArray(value) && value.every((item) => typeof item === 'number')
}

afterEach(() => {
  localStorage.clear()
})

describe('readStoredJson', () => {
  it('returns the stored value when the guard approves', () => {
    writeStoredJson('k', [1, 2])
    expect(readStoredJson('k', [], isNumberList)).toEqual([1, 2])
  })

  it('falls back when the guard rejects the shape', () => {
    writeStoredJson('k', ['a'])
    expect(readStoredJson('k', [9], isNumberList)).toEqual([9])
  })

  it('falls back with a missing key or broken JSON', () => {
    expect(readStoredJson('nada', [9], isNumberList)).toEqual([9])
    localStorage.setItem('k', '{quebrado')
    expect(readStoredJson('k', [9], isNumberList)).toEqual([9])
  })
})

describe('readStoredText / writeStoredText', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('round-trips raw text', () => {
    writeStoredText('layout', 'side')
    expect(localStorage.getItem('layout')).toBe('side')
    expect(readStoredText('layout')).toBe('side')
    expect(readStoredText('missing')).toBeNull()
  })

  it('does not throw when the storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(readStoredText('layout')).toBeNull()
    expect(() => writeStoredText('layout', 'side')).not.toThrow()
  })
})

describe('removeStored and storedKeys', () => {
  it('lists a key family by prefix and removes it', () => {
    localStorage.clear()
    localStorage.setItem('family:a', '1')
    localStorage.setItem('family:b', '1')
    localStorage.setItem('other', '1')

    const keys = storedKeys((key) => key.startsWith('family:'))
    expect(keys.sort()).toEqual(['family:a', 'family:b'])

    for (const key of keys) removeStored(key)
    expect(localStorage.length).toBe(1)
  })

  it('has no keys and does not throw with storage blocked', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => removeStored('x')).not.toThrow()
    vi.restoreAllMocks()
  })
})

describe('versioned keys', () => {
  it('names a theme and a family member under the app and version', () => {
    expect(storeKey('theme')).toBe('lowcodejs:theme:v1')
    expect(storeKey('table-state', 'admin:users')).toBe(
      'lowcodejs:table-state:v1:admin:users',
    )
  })

  it('moves every legacy key to its versioned key, value intact', () => {
    localStorage.clear()
    localStorage.setItem('theme-preference', 'dark')
    localStorage.setItem('chat-sidebar-open', 'true')
    localStorage.setItem('filter-sidebar-open:/logs', 'true')
    localStorage.setItem('chat-messages:ws-a', '[{"id":1}]')
    localStorage.setItem('lcjs:upload:a.bin|10|1', '{"fileId":"f1"}')
    localStorage.setItem('dt:admin:users', '{"columnOrder":["name"]}')
    localStorage.setItem('forum-mentions-unseen:posts:u1', '{}')
    localStorage.setItem('senhas-view', 'cards')
    localStorage.setItem('unrelated', '1')

    migrateLegacyKeys()

    expect(Object.fromEntries(Object.entries(localStorage))).toEqual({
      'lowcodejs:theme:v1': 'dark',
      'lowcodejs:chat-sidebar:v1': 'true',
      'lowcodejs:filter-sidebar:v1:/logs': 'true',
      'lowcodejs:chat-history:v1:ws-a': '[{"id":1}]',
      'lowcodejs:upload-resume:v1:a.bin|10|1': '{"fileId":"f1"}',
      'lowcodejs:table-state:v1:admin:users': '{"columnOrder":["name"]}',
      'lowcodejs:forum-mentions:v1:posts:u1': '{}',
      'lowcodejs:passwords-view:v1': 'cards',
      unrelated: '1',
    })
  })

  it('keeps a versioned value already written over the legacy one', () => {
    localStorage.clear()
    localStorage.setItem('lowcodejs:theme:v1', 'light')
    localStorage.setItem('theme-preference', 'dark')

    migrateLegacyKeys()

    expect(localStorage.getItem('lowcodejs:theme:v1')).toBe('light')
    expect(localStorage.getItem('theme-preference')).toBeNull()
  })

  it('lists a family in both its versioned and legacy forms', () => {
    localStorage.clear()
    migrateLegacyKeys()
    localStorage.setItem(storeKey('chat-history', 'ws-a'), '[]')
    localStorage.setItem('chat-messages:ws-b', '[]')
    localStorage.setItem(storeKey('chat-sidebar'), 'true')

    expect(storedFamilyKeys('chat-history').sort()).toEqual([
      'chat-messages:ws-b',
      'lowcodejs:chat-history:v1:ws-a',
    ])
  })
})

describe('clearAccountStore', () => {
  it('removes what belongs to the account and keeps the device preferences', () => {
    migrateLegacyKeys()
    const account = [
      storeKey('table-state', 'list-view:clients'),
      storeKey('filter-sidebar', '/tables/clients'),
      storeKey('forum-mentions', 'forum-a'),
      storeKey('chat-history', 'ws-a'),
      storeKey('upload-resume', 'a.bin|10|1'),
      // A tab still running the previous build writes the legacy keys.
      'dt:list-view:payroll',
      'chat-messages',
      'lcjs:upload:b.bin|20|2',
    ]
    const device = [
      storeKey('theme'),
      storeKey('chat-sidebar'),
      storeKey('passwords-view'),
      storeKey('editor-recent-colors'),
      'other-app',
    ]
    for (const key of [...account, ...device]) localStorage.setItem(key, '1')

    clearAccountStore()

    expect(Object.keys(localStorage).sort()).toEqual([...device].sort())
  })
})
