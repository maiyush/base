import { ListIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  DescriptionCard,
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import {
  FormShell,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { Badge } from '#/components/ui/badge'
import { userMetadataGroupQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { m } from '#/paraglide/messages.js'

import { USER_METADATA_GROUPS_BACK } from './form-fields'
import { MetadataGroupActions } from './group-actions'
import { MetadataGroupFieldsPanel } from './group-fields-panel'

const route = getRouteApi('/_private/user-metadata-groups/$groupId/')

export function MetadataGroupDetail(): React.JSX.Element {
  const { groupId } = route.useParams()
  const { data } = useSuspenseQuery(userMetadataGroupQueryOptions(groupId))

  return (
    <FormShell
      data-testid="metadata-group-detail-page"
      formId="metadata-group-detail"
      back={USER_METADATA_GROUPS_BACK}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.user_metadata_group_detail_title()}</FormShellTitle>
        <MetadataGroupActions group={data} />
      </FormShellHeader>

      <PageShellContent>
        <section className="flex flex-col gap-6 p-4">
          <DescriptionCard
            icon={ListIcon}
            title={data.name}
          >
            <DescriptionList className="sm:grid-cols-2">
              <DescriptionItem
                label={m.user_metadata_group_detail_identifier()}
              >
                {data.slug}
              </DescriptionItem>
              <DescriptionItem label={m.user_metadata_group_detail_status()}>
                {data.active && (
                  <Badge>{m.user_metadata_groups_active_badge()}</Badge>
                )}
                {!data.active && (
                  <Badge variant="secondary">
                    {m.user_metadata_groups_inactive_badge()}
                  </Badge>
                )}
              </DescriptionItem>
              <DescriptionItem label={m.common_description()}>
                {data.description || '—'}
              </DescriptionItem>
            </DescriptionList>
          </DescriptionCard>
        </section>

        <MetadataGroupFieldsPanel group={data} />
      </PageShellContent>
    </FormShell>
  )
}
