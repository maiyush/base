import { createLazyFileRoute } from '@tanstack/react-router'

import { SettingsDetail } from './-components/detail'

export const Route = createLazyFileRoute('/_private/settings/')({
  component: SettingsDetail,
})
