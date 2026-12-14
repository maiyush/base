import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import type { Document, ObjectId } from 'mongodb'

import { stores } from '#tests/stores-fixtures'

/**
 * An error record written straight into the store, as the log hook does. Default:
 * a 500 of `POST /tables/clientes/rows`; `overrides` swaps what the case measures.
 */
export async function seedErrorLog(
  userId: string | null,
  overrides: Document = {},
): Promise<ObjectId> {
  const { insertedId } = await stores.errorLogs.collection().insertOne({
    statusCode: 500,
    message: 'Erro interno do servidor',
    cause: 'SERVER_ERROR',
    method: 'POST',
    url: '/tables/clientes/rows',
    user: userId,
    errors: null,
    ...overrides,
  })
  return insertedId
}

/** An audit record: a user's ROW CREATE, by default. */
export async function seedAuditLog(
  userId: string,
  overrides: Document = {},
): Promise<ObjectId> {
  const { insertedId } = await stores.loggers.collection().insertOne({
    url: '/tables/clientes/rows',
    user: userId,
    action: LOGGER_ACTION_TYPE.CREATE,
    object: LOGGER_OBJECT_TYPE.ROW,
    object_id: 'row-1',
    content: { name: 'Fulano' },
    ...overrides,
  })
  return insertedId
}
