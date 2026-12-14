import { TableIcon, UsersIcon } from '@phosphor-icons/react'

import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import type { DashboardStats } from '#/integrations/tanstack-query/queries/extensions/apps'
import { formatRelativeTime } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'

type ActivityType = DashboardStats['recentActivity'][number]['type']

const ICON_BY_ACTIVITY_TYPE: Record<ActivityType, React.ElementType> = {
  table_created: TableIcon,
  user_created: UsersIcon,
}

type RecentActivityProps = {
  data: DashboardStats['recentActivity']
}

export function RecentActivity({
  data,
}: RecentActivityProps): React.JSX.Element {
  return (
    <Card data-testid="recent-activity">
      <CardHeader>
        <CardTitle>
          {m.app_dashboard_recent_activity_recent_activity()}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.length === 0 && (
          <Empty className="p-4">
            <EmptyHeader>
              <EmptyDescription>
                {m.app_dashboard_recent_activity_no_recent_activity_actions_tables()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {data.length > 0 && (
          <ItemGroup className="gap-0">
            {data.map((activity) => {
              // The server may send a type this client does not know yet.
              const Icon = ICON_BY_ACTIVITY_TYPE[activity.type] ?? TableIcon
              const relative = formatRelativeTime(activity.time)
              return (
                <Item
                  key={activity.id}
                  size="sm"
                  className="-mx-2 px-2 hover:bg-muted/50"
                >
                  <ItemMedia
                    variant="icon"
                    className="size-8 rounded-full bg-primary/10 text-primary"
                  >
                    <Icon />
                  </ItemMedia>
                  <ItemContent className="min-w-0">
                    <ItemTitle className="w-full truncate">
                      {activity.description}
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions className="text-xs text-muted-foreground">
                    {relative}
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}
