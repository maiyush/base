import { createFileRoute } from '@tanstack/react-router'

import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { UpdateSettingFormSkeleton } from './-components/settings-fields-skeleton'

export const Route = createFileRoute('/_private/settings/')({
  loader: ({ context }) =>
    context.queryClient.query({
      ...settingQueryOptions(),
      staleTime: 'static',
    }),
  pendingComponent: UpdateSettingFormSkeleton,
  head: createRouteHead({ title: m.settings_page_title }),
})
