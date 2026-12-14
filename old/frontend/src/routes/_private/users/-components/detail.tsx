import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  FormShell,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { userQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { m } from '#/paraglide/messages.js'

import { USERS_BACK } from './form-fields'
import { UserDetailActions } from './user-detail-actions'
import { UserView } from './user-view'

const route = getRouteApi('/_private/users/$userId/')

export function UserDetail(): React.JSX.Element {
  const { userId } = route.useParams()

  const { data } = useSuspenseQuery(userQueryOptions(userId))
  const { data: groups } = useSuspenseQuery(userMetadataGroupsQueryOptions())

  // Hard-delete is MASTER-only, same as the listing; resolved through the group
  // closure, not only the main group.
  const { master } = usePlaneAccess()

  // In read mode, discarding is leaving the screen — the FormShell default.
  return (
    <FormShell
      data-testid="user-detail-page"
      formId="user-detail"
      back={USERS_BACK}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.users_detail_user_details()}</FormShellTitle>
        <UserDetailActions
          user={data}
          master={master}
        />
      </FormShellHeader>

      <PageShellContent>
        <UserView
          data={data}
          groups={groups}
        />
      </PageShellContent>
    </FormShell>
  )
}
