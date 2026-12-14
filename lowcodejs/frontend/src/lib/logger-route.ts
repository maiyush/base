import type { LinkProps } from '@tanstack/react-router'

import { LOGGER_OBJECT_TYPE } from '#/lib/entity'
import type {
  AdministratorAuditLogShowResponse,
  Merge,
  ValueOf,
} from '@lowcodejs/shared'

/** `<Link>` props: each target below is a literal route, checked by the router. */
export type LoggerNavigateTarget = LinkProps

type TableMatch = { slug: string }
type TableChildMatch = Merge<TableMatch, { childId: string }>

// The `([^/?]+)` groups never match empty: if the regex matched, they exist. The
// check only makes that explicit for `noUncheckedIndexedAccess`.
function matchTableChild(url: string, pattern: RegExp): TableChildMatch | null {
  const match = url.match(pattern)
  if (!match) return null
  const [, slug, childId] = match
  if (!slug || !childId) return null
  return { slug, childId }
}

function matchTableRow(url: string): TableChildMatch | null {
  return matchTableChild(url, /\/tables\/([^/?]+)\/rows\/([^/?]+)/)
}

function matchTableField(url: string): TableChildMatch | null {
  return matchTableChild(url, /\/tables\/([^/?]+)\/fields\/([^/?]+)/)
}

function matchTableGroupField(url: string): TableChildMatch | null {
  return matchTableChild(url, /\/tables\/([^/?]+)\/groups\/([^/?]+)\/fields/)
}

function matchTableSlug(url: string): TableMatch | null {
  const match = url.match(/\/tables\/([^/?]+)/)
  if (!match) return null
  const [, slug] = match
  if (!slug) return null
  return { slug }
}

function tableTarget(slug: string): LoggerNavigateTarget {
  return { to: '/tables/$slug', params: { slug } }
}

/** The screen of the table whose slug appears in the logged URL, when it does. */
function tableFromUrl(url: string): LoggerNavigateTarget | null {
  const match = matchTableSlug(url)
  if (!match) return null
  return tableTarget(match.slug)
}

type TargetResolver = (
  id: string | null,
  url: string,
) => LoggerNavigateTarget | null

/** A record without its own screen to open. */
function noTarget(): null {
  return null
}

function rowTarget(
  _id: string | null,
  url: string,
): LoggerNavigateTarget | null {
  const rowMatch = matchTableRow(url)
  if (rowMatch) {
    return {
      to: '/tables/$slug/row/$rowId',
      params: { slug: rowMatch.slug, rowId: rowMatch.childId },
    }
  }
  return tableFromUrl(url)
}

/**
 * The target of each logged object type. Total through the `Record`: a new type in the
 * enum without a target does not compile.
 */
const TARGET_BY_OBJECT: Readonly<
  Record<ValueOf<typeof LOGGER_OBJECT_TYPE>, TargetResolver>
> = {
  [LOGGER_OBJECT_TYPE.PROFILE]: () => ({ to: '/profile' }),
  [LOGGER_OBJECT_TYPE.SETTING]: () => ({ to: '/settings' }),
  [LOGGER_OBJECT_TYPE.EXTENSION]: () => ({ to: '/extensions' }),
  [LOGGER_OBJECT_TYPE.USER]: (id) => {
    if (id) return { to: '/users/$userId', params: { userId: id } }
    return { to: '/users' }
  },
  [LOGGER_OBJECT_TYPE.USER_GROUP]: (id) => {
    if (id) return { to: '/groups/$groupId', params: { groupId: id } }
    return { to: '/groups' }
  },
  [LOGGER_OBJECT_TYPE.MENU]: (id) => {
    if (id) return { to: '/menus/$menuId', params: { menuId: id } }
    return { to: '/menus' }
  },
  [LOGGER_OBJECT_TYPE.PAGE]: (id) => {
    if (id) return { to: '/pages/$slug', params: { slug: id } }
    return null
  },
  [LOGGER_OBJECT_TYPE.TABLE]: (id) => {
    if (id) return tableTarget(id)
    return { to: '/tables' }
  },
  [LOGGER_OBJECT_TYPE.ROW]: rowTarget,
  [LOGGER_OBJECT_TYPE.GROUP_ROW]: rowTarget,
  [LOGGER_OBJECT_TYPE.FIELD]: (_id, url) => {
    const groupFieldMatch = matchTableGroupField(url)
    if (groupFieldMatch) return tableTarget(groupFieldMatch.slug)
    const fieldMatch = matchTableField(url)
    if (fieldMatch) {
      return {
        to: '/tables/$slug/field/$fieldId',
        params: { slug: fieldMatch.slug, fieldId: fieldMatch.childId },
      }
    }
    // The table screen, not `/field/management`: that route does not exist, and the
    // field log link without an id fell on "not found".
    return tableFromUrl(url)
  },
  [LOGGER_OBJECT_TYPE.GROUP_FIELD]: (_id, url) => {
    const groupFieldMatch = matchTableGroupField(url)
    if (groupFieldMatch) return tableTarget(groupFieldMatch.slug)
    return tableFromUrl(url)
  },
  [LOGGER_OBJECT_TYPE.PERMISSION]: noTarget,
  [LOGGER_OBJECT_TYPE.SETUP]: noTarget,
  [LOGGER_OBJECT_TYPE.STORAGE]: noTarget,
  [LOGGER_OBJECT_TYPE.AI_TOOL]: noTarget,
  [LOGGER_OBJECT_TYPE.WORKSPACE]: noTarget,
}

export function resolveLoggerNavigateTarget(
  entry: AdministratorAuditLogShowResponse,
): LoggerNavigateTarget | null {
  const url = entry.url.split('?')[0] ?? ''
  const id = entry.object_id ?? null
  if (!entry.object) return null
  return TARGET_BY_OBJECT[entry.object](id, url)
}
