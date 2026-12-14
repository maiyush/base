import type { Row } from '@lowcodejs/shared'

import type { GuardEvalContext } from '#services/row-access-guard/row-access-guard.service'

/** The evaluation context of a regular user, without a group or privilege. */
export function guardContext(
  overrides: Partial<GuardEvalContext> = {},
): GuardEvalContext {
  return {
    user: undefined,
    userId: 'u1',
    groupIds: new Set<string>(),
    isPrivileged: false,
    ...overrides,
  }
}

/** A minimal row, with the date stamps. */
export function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    _id: 'row',
    createdAt: new Date(),
    updatedAt: null,
    trashedAt: null,
    ...overrides,
  }
}
