import { CopyIcon } from '@phosphor-icons/react'

import { JsonBlock, MetaRow } from '#/components/common/meta-row'
import { Button } from '#/components/ui/button'
import { formatDate } from '#/lib/i18n'
import { copyText } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type { AdministratorAuditLogShowResponse } from '@lowcodejs/shared'

import { ActionBadge } from './action-badge'
import { loggerObjectName, loggerObjectTypeLabel } from './constants'

type LogViewProps = {
  readonly data: AdministratorAuditLogShowResponse
}

/**
 * The `object_id` of a bulk action arrives with several comma-separated ids:
 * on a single line it blew the width and there was no way to copy one.
 * Each id becomes an item with its own copy button.
 */
function ObjectIds({
  value,
}: {
  readonly value: string | null
}): React.JSX.Element {
  const ids = (value ?? '')
    .split(/[,\s]+/)
    .map((id) => id.trim())
    .filter(Boolean)

  if (ids.length === 0) {
    return (
      <span className="text-muted-foreground">{m.common_not_provided()}</span>
    )
  }

  return (
    <ul className="flex flex-col gap-1">
      {ids.map((id) => (
        <li
          key={id}
          className="flex min-w-0 items-center gap-1"
        >
          <code className="truncate font-mono text-xs">{id}</code>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="shrink-0"
            aria-label={m.logs_detail_view_copy_id({ id })}
            onClick={() =>
              void copyText(id, { title: m.logs_detail_view_id_copied() })
            }
          >
            <CopyIcon />
          </Button>
        </li>
      ))}
    </ul>
  )
}

export function LogView({ data }: LogViewProps): React.JSX.Element {
  const objectName = loggerObjectName(data)

  return (
    <section
      className="flex flex-col gap-3 p-4"
      data-testid="log-detail-view"
    >
      <div className="rounded-md border bg-muted/30">
        <MetaRow
          label={m.common_date()}
          value={formatDate(data.createdAt)}
        />
        <MetaRow
          label={m.common_user()}
          value={
            <>
              {data.user && (
                <span title={data.user.email}>
                  {data.user.name}{' '}
                  <span className="text-muted-foreground">
                    ({data.user.email})
                  </span>
                </span>
              )}
              {!data.user && (
                <span className="italic text-muted-foreground">
                  {m.logs_detail_view_anonymous()}
                </span>
              )}
            </>
          }
        />
        <MetaRow
          label={m.logs_detail_view_action()}
          value={<ActionBadge action={data.action} />}
        />
        <MetaRow
          label={m.logs_detail_view_object_type()}
          value={loggerObjectTypeLabel(data.object)}
        />
        {objectName && (
          <MetaRow
            label={m.logs_detail_view_object()}
            value={objectName}
          />
        )}
        <MetaRow
          label={m.logs_detail_view_object_id()}
          value={<ObjectIds value={data.object_id} />}
        />
        <MetaRow
          label="URL"
          value={<span className="font-mono text-xs">{data.url}</span>}
        />
      </div>

      <JsonBlock
        title={m.logs_detail_view_content()}
        value={data.content}
        emptyMessage={m.logs_detail_view_action_sent_no_body_query()}
      />
    </section>
  )
}
