import { createLazyFileRoute } from '@tanstack/react-router'

import { ModuleEntry } from '../../-components/entry'

export const Route = createLazyFileRoute('/_private/e/$package/$id/')({
  component: ModuleEntry,
})
