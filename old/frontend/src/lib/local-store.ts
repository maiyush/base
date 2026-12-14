import { isRecord } from './payload-guard'
import { textOf } from './text-of'

/**
 * Every family the app keeps in `localStorage`, by theme. The stored key is
 * `lowcodejs:<theme>:v1` (plus `:<suffix>` for a family with one key per table,
 * list, workspace or file): the app name keeps it apart from other apps on the
 * same origin, and the version lets a future change of shape start clean.
 *
 * `legacy` is the key the theme used before versioning: `exact` for the bare
 * key, `prefix` for its derived keys. `migrateLegacyKeys` moves them once, so a
 * deploy does not reset anyone's theme, panels, chat or upload resume.
 */
type LegacyKeys = { readonly exact?: string; readonly prefix?: string }

export const STORE_THEMES = {
  theme: { legacy: { exact: 'theme-preference' } },
  'chat-sidebar': { legacy: { exact: 'chat-sidebar-open' } },
  'filter-sidebar': {
    legacy: { exact: 'filter-sidebar-open', prefix: 'filter-sidebar-open:' },
  },
  'chat-history': {
    legacy: { exact: 'chat-messages', prefix: 'chat-messages:' },
  },
  'upload-resume': { legacy: { prefix: 'lcjs:upload:' } },
  'table-state': { legacy: { prefix: 'dt:' } },
  'forum-mentions': { legacy: { prefix: 'forum-mentions-unseen:' } },
  'forum-composer': { legacy: { exact: 'forum-composer-layout' } },
  'editor-recent-colors': { legacy: { exact: 'editor-recent-colors' } },
  'editor-recent-highlight': { legacy: { exact: 'editor-recent-highlight' } },
  'passwords-view': { legacy: { exact: 'senhas-view' } },
} as const satisfies Record<string, { readonly legacy: LegacyKeys }>

export type StoreTheme = keyof typeof STORE_THEMES

const STORE_APP = 'lowcodejs'

const STORE_VERSION = 'v1'

/** `lowcodejs:<theme>:v1`, or `lowcodejs:<theme>:v1:<suffix>` for a family. */
export function storeKey(theme: StoreTheme, suffix?: string): string {
  return versionedKey(theme, suffix)
}

function versionedKey(theme: string, suffix?: string): string {
  const base = `${STORE_APP}:${theme}:${STORE_VERSION}`
  if (suffix === undefined) return base
  return `${base}:${suffix}`
}

/** The current key a legacy key moves to, or `null` when it is not one. */
function migratedKeyOf(key: string): string | null {
  for (const [theme, { legacy }] of Object.entries(STORE_THEMES)) {
    const keys: LegacyKeys = legacy
    if (keys.exact === key) return versionedKey(theme)
    if (keys.prefix && key.startsWith(keys.prefix)) {
      return versionedKey(theme, key.slice(keys.prefix.length))
    }
  }
  return null
}

let migrated = false

/**
 * Moves every legacy key to its versioned key and removes the legacy one. A
 * versioned key already written wins: it is newer than the legacy value. Runs
 * once per page, before the first read or write through this module; a
 * blocked storage just tries again on the next access.
 */
export function migrateLegacyKeys(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      const next = migratedKeyOf(key)
      if (next === null) continue
      const value = localStorage.getItem(key)
      if (value !== null && localStorage.getItem(next) === null) {
        localStorage.setItem(next, value)
      }
      localStorage.removeItem(key)
    }
    migrated = true
  } catch {
    // Unavailable storage (SSR, private tab): nothing to move yet.
  }
}

function ensureMigrated(): void {
  if (!migrated) migrateLegacyKeys()
}

/**
 * The stored keys of a family, versioned and legacy: logout clears both, so a
 * tab still running the previous build cannot leave a key behind.
 */
export function storedFamilyKeys(theme: StoreTheme): Array<string> {
  const base = storeKey(theme)
  const keys: LegacyKeys = STORE_THEMES[theme].legacy
  return storedKeys(
    (key) =>
      key === base ||
      key.startsWith(`${base}:`) ||
      key === keys.exact ||
      Boolean(keys.prefix && key.startsWith(keys.prefix)),
  )
}

/**
 * The families that belong to the signed-in account, and not to the device:
 * the chat with the assistant, the upload resumes (name, size and an open
 * multipart), the columns hidden per table, the filter panel per list and the
 * unseen forum mentions. The last three are keyed by table slug and path, so
 * they tell the next account in this browser which tables and fields the
 * previous one opened, possibly in another workspace. The rest (theme, panels
 * open, editor colors, passwords view mode) says nothing about the account
 * and survives the logout.
 */
const ACCOUNT_THEMES = [
  'chat-history',
  'upload-resume',
  'table-state',
  'filter-sidebar',
  'forum-mentions',
] as const satisfies ReadonlyArray<StoreTheme>

/** Removes every account family, versioned and legacy. Logout calls it. */
export function clearAccountStore(): void {
  for (const theme of ACCOUNT_THEMES) {
    for (const key of storedFamilyKeys(theme)) removeStored(key)
  }
}

/**
 * JSON in `localStorage`, without blowing up: a missing key, broken JSON or unavailable
 * storage (private tab, SSR) return the `fallback`, and a full quota only
 * stops writing. It was hand-written in the chat history and in the persisted
 * table state.
 *
 * The value read is outside data (another app version, an extension, a user messing
 * with devtools): `isValid` checks the shape and, when it fails, the `fallback` applies.
 */
export function readStoredJson<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T,
): T {
  try {
    ensureMigrated()
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!isValid(parsed)) return fallback
    return parsed
  } catch {
    return fallback
  }
}

/**
 * A map of id lists read from the text stored in `localStorage` (the forum
 * mentions already seen, per channel). Anything outside the `{ key: [ids] }`
 * shape becomes empty, without throwing.
 */
export function parseStoredIdLists(
  raw: string | null,
): Record<string, Array<string>> {
  if (!raw) return {}
  try {
    // `JSON.parse` returns `any`: `unknown` forces the check below to hold.
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => {
        let normalized: Array<string> = []
        if (Array.isArray(value)) {
          normalized = value.map((item) => textOf(item)).filter(Boolean)
        }
        return [key, normalized]
      }),
    )
  } catch {
    return {}
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  try {
    ensureMigrated()
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Full quota or unavailable storage: it just does not write.
  }
}

/**
 * Raw text in `localStorage` (a value that was never JSON, like the forum composer
 * position). Unavailable storage or a missing key return `null`.
 */
export function readStoredText(key: string): string | null {
  try {
    ensureMigrated()
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Writes raw text; a full quota or unavailable storage just does not write. */
export function writeStoredText(key: string, value: string): void {
  try {
    ensureMigrated()
    localStorage.setItem(key, value)
  } catch {
    // Full quota or unavailable storage: it just does not write.
  }
}

/** Removes a key; unavailable storage just keeps it. */
export function removeStored(key: string): void {
  try {
    ensureMigrated()
    localStorage.removeItem(key)
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/**
 * The stored keys that pass `matches` (a family by prefix, for example).
 * Unavailable storage has no keys.
 */
export function storedKeys(matches: (key: string) => boolean): Array<string> {
  try {
    ensureMigrated()
    return Object.keys(localStorage).filter(matches)
  } catch {
    return []
  }
}
