import { csvTable } from '#/lib/csv-export'
import type { AdministratorErrorLogShowResponse } from '@lowcodejs/shared'

import { errorLogUserEmail } from './error-log-user'

export function entriesToCsv(
  entries: ReadonlyArray<AdministratorErrorLogShowResponse>,
): string {
  const header = [
    'createdAt',
    'statusCode',
    'message',
    'cause',
    'method',
    'url',
    'user_email',
    'errors',
  ]
  const rows = entries.map((entry) => [
    entry.createdAt,
    String(entry.statusCode),
    entry.message,
    entry.cause ?? '',
    entry.method,
    entry.url,
    errorLogUserEmail(entry.user),
    JSON.stringify(entry.errors ?? null),
  ])
  return csvTable([header, ...rows])
}
