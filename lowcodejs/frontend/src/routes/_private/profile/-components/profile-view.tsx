import { UserIcon, UsersIcon } from '@phosphor-icons/react'

import {
  DescriptionCard,
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { MetadataView } from '#/components/common/user-metadata'
import { Badge } from '#/components/ui/badge'
import { resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserShowResponse,
} from '@lowcodejs/shared'

type ProfileViewProps = {
  readonly data: AdministratorUserShowResponse
  readonly groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
}

export function ProfileView({
  data,
  groups,
}: ProfileViewProps): React.JSX.Element {
  return (
    <section
      className="flex flex-col gap-6 p-4"
      data-testid="profile-view"
    >
      <DescriptionCard
        icon={UserIcon}
        title={m.profile_view_personal_data()}
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.common_name()}>
            {data.name || '-'}
          </DescriptionItem>
          <DescriptionItem label="E-mail">{data.email || '-'}</DescriptionItem>

          {/* Editable on the form: read mode shows it too, otherwise the value only
              showed when entering edit mode. Missing counts as on. */}
          <DescriptionItem label={m.profile_view_visual_notifications()}>
            {(data.notificationsEnabled ?? true) && m.profile_view_on()}
            {!(data.notificationsEnabled ?? true) && m.profile_view_off()}
          </DescriptionItem>
        </DescriptionList>
      </DescriptionCard>

      <DescriptionCard
        icon={UsersIcon}
        title={m.common_group()}
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.profile_view_group_name()}>
            <Badge variant="secondary">{resolveGroupName(data.group)}</Badge>
          </DescriptionItem>
          <DescriptionItem label={m.common_description()}>
            {data.group.description ||
              m.profile_view_no_description_available()}
          </DescriptionItem>
        </DescriptionList>
      </DescriptionCard>

      <MetadataView
        groups={groups}
        values={data.metadata}
      />
    </section>
  )
}
