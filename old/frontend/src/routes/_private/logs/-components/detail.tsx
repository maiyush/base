import { ArrowSquareOutIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { buttonVariants } from '#/components/ui/button'
import { useHistoryBack } from '#/hooks/use-history-back'
import { logQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import { cn } from '#/lib/cn'
import { resolveLoggerNavigateTarget } from '#/lib/logger-route'
import { m } from '#/paraglide/messages.js'

import { LogView } from './detail-view'

const route = getRouteApi('/_private/logs/$logId/')

export function LogDetail(): React.JSX.Element {
  const { logId } = route.useParams()

  const { data } = useSuspenseQuery(logQueryOptions(logId))

  const goBack = useHistoryBack('/logs')

  const targetLink = resolveLoggerNavigateTarget(data)

  return (
    <PageShell data-testid="log-detail-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack onClick={goBack} />
          <PageHeaderTitle>{m.logs_detail_log_details()}</PageHeaderTitle>
        </PageHeader>

        {targetLink && (
          <Link
            {...targetLink}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            data-slot="button"
            data-testid="log-detail-open-target"
          >
            <ArrowSquareOutIcon data-icon="inline-start" />
            {m.logs_detail_open_destination()}
          </Link>
        )}
      </PageShellHeader>

      <PageShellContent>
        <LogView data={data} />
      </PageShellContent>
    </PageShell>
  )
}
