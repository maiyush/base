import { createLazyFileRoute } from '@tanstack/react-router'

import { ExtensionsView } from './-components/view'

export const Route = createLazyFileRoute('/_private/extensions/')({
  component: ExtensionsView,
})
