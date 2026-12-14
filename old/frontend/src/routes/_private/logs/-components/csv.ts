import { csvTable } from '#/lib/csv-export'
import type { AdministratorAuditLogShowResponse } from '@lowcodejs/shared'

export function entriesToCsv(
  entries: ReadonlyArray<AdministratorAuditLogShowResponse>,
): string {
  const header = [
    'createdAt',
    'user_id',
    'user_email',
    'action',
    'object',
    'object_id',
    'url',
    'creator',
    'objectCreatedAt',
    'updater',
    'objectUpdatedAt',
    'content',
  ]
  const rows = entries.map((entry) => [
    entry.createdAt,
    entry.user?._id ?? '',
    entry.user?.email ?? '',
    entry.action,
    entry.object ?? '',
    entry.object_id ?? '',
    entry.url,
    entry.creator?.email ?? '',
    entry.objectCreatedAt ?? '',
    entry.updater?.email ?? '',
    entry.objectUpdatedAt ?? '',
    JSON.stringify(entry.content ?? {}),
  ])
  return csvTable([header, ...rows])
}
