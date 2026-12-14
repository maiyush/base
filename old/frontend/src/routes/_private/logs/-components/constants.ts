import type { Icon } from '@phosphor-icons/react'
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  RobotIcon,
  SparkleIcon,
  TrashIcon,
} from '@phosphor-icons/react'

import {
  AUDIT_TOGGLEABLE_ACTIONS,
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
} from '#/lib/entity'
import type { AuditToggleableAction } from '#/lib/entity'
import { LOGGER_OBJECT_LABEL } from '#/lib/labels'
import { isRecord, recordText } from '#/lib/payload-guard'
import type { BadgeVariant } from '#/lib/status-badge'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorAuditLogShowResponse,
  ValueOf,
} from '@lowcodejs/shared'

export const ROUTE_ID = '/_private/logs/'

export type ActionType = ValueOf<typeof LOGGER_ACTION_TYPE>
export type ObjectType = ValueOf<typeof LOGGER_OBJECT_TYPE>

export const ACTION_OPTIONS = Object.values(LOGGER_ACTION_TYPE)

/**
 * The AI ones are not user actions: they stay out of `AUDIT_TOGGLEABLE_ACTIONS` and
 * out of the stat bar counters. The guard exists for TS to prove
 * it on the index, instead of an `in` it does not narrow.
 */
export function isToggleableAction(
  action: ActionType,
): action is AuditToggleableAction {
  return AUDIT_TOGGLEABLE_ACTIONS.some((toggleable) => toggleable === action)
}

export const OBJECT_OPTIONS = Object.values(LOGGER_OBJECT_TYPE)

export const ACTION_META: Record<
  ActionType,
  { readonly icon: Icon; readonly variant: BadgeVariant }
> = {
  CREATE: { icon: PlusIcon, variant: 'success' },
  UPDATE: { icon: PencilIcon, variant: 'warning' },
  VIEW: { icon: EyeIcon, variant: 'info' },
  DELETE: { icon: TrashIcon, variant: 'destructive' },
  ARCHIVE: { icon: ArchiveIcon, variant: 'warning' },
  TRASH: { icon: TrashIcon, variant: 'warning' },
  RESTORE: { icon: ArrowCounterClockwiseIcon, variant: 'info' },
  // The backend records both through the chat service, so they reach the
  // listing and the detail. Without an entry here `ActionBadge` read `.icon` from
  // `undefined` and brought down the whole table.
  AI_CALL: { icon: RobotIcon, variant: 'outline' },
  AI_RESPONSE: { icon: SparkleIcon, variant: 'outline' },
}

/**
 * Readable name of the log object: the label resolved by the API; without it (object
 * deleted), the `name` the request sent (create and edit save the body
 * through the allowlist); otherwise `null` and the screen falls back to the id.
 */
export function loggerObjectName(
  entry: AdministratorAuditLogShowResponse,
): string | null {
  if (entry.objectLabel !== undefined && entry.objectLabel !== null) {
    return entry.objectLabel
  }
  const body = entry.content?.body
  if (!isRecord(body)) return null
  return recordText(body, 'name') || null
}

/** The label of the log object type, or "Não informado". */
export function loggerObjectTypeLabel(
  object: AdministratorAuditLogShowResponse['object'],
): string {
  if (!object) return m.common_not_provided()
  return LOGGER_OBJECT_LABEL[object]()
}
