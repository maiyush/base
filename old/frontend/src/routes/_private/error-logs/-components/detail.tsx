import { ArrowCounterClockwiseIcon, ChecksIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { useHistoryBack } from '#/hooks/use-history-back'
import { errorLogQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import { m } from '#/paraglide/messages.js'

import { ErrorLogView } from './detail-view'
import { useResolveErrorLog } from '../-use-resolve-error-log'

const route = getRouteApi('/_private/error-logs/$errorLogId/')

export function ErrorLogDetail(): React.JSX.Element {
  const { errorLogId } = route.useParams()

  const { data } = useSuspenseQuery(errorLogQueryOptions(errorLogId))

  const { mutate: resolveErrorLog, isPending } = useResolveErrorLog()

  const goBack = useHistoryBack('/error-logs')

  const handleResolve = (): void => {
    resolveErrorLog({ id: data._id, resolved: !data.resolved })
  }

  return (
    <PageShell data-testid="error-log-detail-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack onClick={goBack} />
          <PageHeaderTitle>
            {m.error_logs_detail_error_details()}
          </PageHeaderTitle>
        </PageHeader>

        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={handleResolve}
          data-testid="error-log-detail-resolve"
        >
          {isPending && <Spinner data-icon="inline-start" />}
          {!data.resolved && (
            <React.Fragment>
              {!isPending && <ChecksIcon data-icon="inline-start" />}
              <span>{m.error_logs_detail_mark_resolved()}</span>
            </React.Fragment>
          )}
          {data.resolved && (
            <React.Fragment>
              {!isPending && (
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
              )}
              <span>{m.error_logs_detail_reopen()}</span>
            </React.Fragment>
          )}
        </Button>
      </PageShellHeader>

      <PageShellContent>
        <ErrorLogView data={data} />
      </PageShellContent>
    </PageShell>
  )
}
