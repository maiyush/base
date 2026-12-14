import { ShieldCheckIcon, UsersIcon } from '@phosphor-icons/react'

import {
  DescriptionCard,
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Badge } from '#/components/ui/badge'
import { resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

import { permissionLabel } from './field-permission-checklist'

type GroupViewProps = {
  readonly data: AdministratorUserGroupShowResponse
}

function renderPermissions(
  permissions: AdministratorUserGroupShowResponse['permissions'],
): React.JSX.Element {
  if (permissions.length === 0) {
    return <span>-</span>
  }

  return (
    <div className="flex flex-wrap gap-1">
      {permissions.map((permission) => (
        <Badge
          key={permission._id}
          variant="secondary"
        >
          {permissionLabel(permission)}
        </Badge>
      ))}
    </div>
  )
}

export function GroupView({ data }: GroupViewProps): React.JSX.Element {
  return (
    <section
      className="flex flex-col gap-6 p-4"
      data-testid="group-detail-view"
    >
      <DescriptionCard
        icon={UsersIcon}
        title={m.groups_group_view_group_information()}
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.groups_group_view_slug_identifier()}>
            {resolveGroupName({ slug: data.slug, name: data.slug }) || '-'}
          </DescriptionItem>
          <DescriptionItem label={m.common_name()}>
            {data.name || '-'}
          </DescriptionItem>
          <DescriptionItem
            label={m.common_description()}
            className="sm:col-span-2"
          >
            {data.description || '-'}
          </DescriptionItem>
        </DescriptionList>
      </DescriptionCard>

      <DescriptionCard
        icon={ShieldCheckIcon}
        title={m.groups_group_view_permissions()}
      >
        <DescriptionList>
          <DescriptionItem label={m.groups_group_view_assigned_permissions()}>
            {renderPermissions(data.permissions)}
          </DescriptionItem>
        </DescriptionList>
      </DescriptionCard>
    </section>
  )
}
