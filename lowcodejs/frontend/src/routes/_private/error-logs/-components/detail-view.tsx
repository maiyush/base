import { JsonBlock, MetaRow } from '#/components/common/meta-row'
import { formatDate } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'
import type { AdministratorErrorLogShowResponse } from '@lowcodejs/shared'

import { ErrorLogUser } from './error-log-user'
import { StatusBadge } from './status-badge'

type ErrorLogViewProps = {
  readonly data: AdministratorErrorLogShowResponse
}

export function ErrorLogView({ data }: ErrorLogViewProps): React.JSX.Element {
  return (
    <section
      className="flex flex-col gap-3 p-4"
      data-testid="error-log-detail-view"
    >
      <div className="rounded-md border bg-muted/30">
        <MetaRow
          label={m.common_date()}
          value={formatDate(data.createdAt)}
        />
        <MetaRow
          label={m.common_status()}
          value={<StatusBadge status={data.statusCode} />}
        />
        <MetaRow
          label={m.error_logs_detail_view_message()}
          value={data.message}
        />
        <MetaRow
          label={m.error_logs_detail_view_cause()}
          value={
            data.cause ?? (
              <span className="text-muted-foreground">
                {m.common_not_provided()}
              </span>
            )
          }
        />
        <MetaRow
          label={m.common_user()}
          value={
            <ErrorLogUser
              user={data.user}
              withEmail
            />
          }
        />
        <MetaRow
          label={m.error_logs_detail_view_method()}
          value={<span className="font-mono text-xs">{data.method}</span>}
        />
        <MetaRow
          label="URL"
          value={
            <span className="flex flex-col gap-0.5">
              <span className="font-mono text-xs">{data.url}</span>
              <span className="text-xs text-muted-foreground">
                {m.error_logs_detail_view_query_parameters_omitted_security()}
              </span>
            </span>
          }
        />
        <MetaRow
          label={m.error_logs_detail_view_state()}
          value={
            <>
              {data.resolved && (
                <span className="text-success">
                  {m.error_logs_detail_view_resolved()}
                  {data.resolvedAt &&
                    m.error_logs_detail_view_on({
                      value: formatDate(data.resolvedAt),
                    })}
                </span>
              )}
              {!data.resolved && (
                <span className="text-muted-foreground">
                  {m.error_logs_detail_view_open()}
                </span>
              )}
            </>
          }
        />
      </div>

      <JsonBlock
        title={m.error_logs_detail_view_errors_field()}
        value={data.errors}
        emptyMessage={m.error_logs_detail_view_error_brought_no_details_field()}
      />
    </section>
  )
}
