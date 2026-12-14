export const LOGGER_ACTION_TYPE = {
  VIEW: 'VIEW',
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  // A soft delete the hook tells apart by the route (e.g. archiving a workspace,
  // `PATCH /workspaces/:_id/archive`, which cascades). See `ACTION_OVERRIDE`
  // in `app/hooks/logger/logger.service.ts`.
  ARCHIVE: 'ARCHIVE',
  // Sending to the trash and restoring (routes `/archive`, `/bulk-archive`,
  // `/unarchive`, `/bulk-unarchive`): the PATCH became "Edicao" with the id list.
  TRASH: 'TRASH',
  RESTORE: 'RESTORE',
  AI_CALL: 'AI_CALL',
  AI_RESPONSE: 'AI_RESPONSE',
} as const

export type LoggerActionType =
  (typeof LOGGER_ACTION_TYPE)[keyof typeof LOGGER_ACTION_TYPE]

export const LOGGER_ACTION_TYPES: ReadonlyArray<LoggerActionType> =
  Object.values(LOGGER_ACTION_TYPE)

/**
 * Actions the MASTER turns on/off in the history through the settings screen.
 * The AI ones (AI_CALL/AI_RESPONSE) are left out: they are written by the
 * chat service, not by the HTTP hook, and are not user actions.
 */
export const AUDIT_TOGGLEABLE_ACTIONS = [
  LOGGER_ACTION_TYPE.VIEW,
  LOGGER_ACTION_TYPE.CREATE,
  LOGGER_ACTION_TYPE.UPDATE,
  LOGGER_ACTION_TYPE.DELETE,
] as const

export const LOGGER_OBJECT_TYPE = {
  TABLE: 'TABLE',
  FIELD: 'FIELD',
  ROW: 'ROW',
  MENU: 'MENU',
  USER: 'USER',
  EXTENSION: 'EXTENSION',
  GROUP_FIELD: 'GROUP_FIELD',
  GROUP_ROW: 'GROUP_ROW',
  PAGE: 'PAGE',
  PERMISSION: 'PERMISSION',
  PROFILE: 'PROFILE',
  SETTING: 'SETTING',
  SETUP: 'SETUP',
  STORAGE: 'STORAGE',
  USER_GROUP: 'USER_GROUP',
  AI_TOOL: 'AI_TOOL',
  WORKSPACE: 'WORKSPACE',
} as const

export type LoggerObjectType =
  (typeof LOGGER_OBJECT_TYPE)[keyof typeof LOGGER_OBJECT_TYPE]

export const LOGGER_OBJECT_TYPES: ReadonlyArray<LoggerObjectType> =
  Object.values(LOGGER_OBJECT_TYPE)
