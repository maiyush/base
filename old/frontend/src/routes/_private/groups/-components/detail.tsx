import { LockSimpleIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  FormShell,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { groupQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { isSystemGroup } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import { GROUPS_BACK } from './form-fields'
import { GroupDetailActions } from './group-detail-actions'
import { GroupView } from './group-view'

const route = getRouteApi('/_private/groups/$groupId/')

export function GroupDetail(): React.JSX.Element {
  const { groupId } = route.useParams()

  const { data } = useSuspenseQuery(groupQueryOptions(groupId))

  // Hard-delete is MASTER-only, same as the listing; resolved through the group
  // closure, not only the main group.
  const { master } = usePlaneAccess()

  return (
    <FormShell
      data-testid="group-detail-page"
      formId="group-detail"
      back={GROUPS_BACK}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.groups_detail_group_details()}</FormShellTitle>

        <GroupDetailActions
          group={data}
          master={master}
        />
      </FormShellHeader>

      <PageShellContent>
        {isSystemGroup(data) && (
          <Alert
            variant="info"
            className="m-2 mb-0 w-auto"
            data-testid="group-system-notice"
          >
            <LockSimpleIcon />
            <AlertTitle>{m.groups_detail_system_group()}</AlertTitle>
            <AlertDescription>
              {m.groups_detail_four_system_groups_cannot_edited()}
            </AlertDescription>
          </Alert>
        )}
        <GroupView data={data} />
      </PageShellContent>
    </FormShell>
  )
}
