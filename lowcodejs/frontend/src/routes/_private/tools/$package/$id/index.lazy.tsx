import { createLazyFileRoute } from '@tanstack/react-router'

import { ToolEntry } from '../../-components/entry'

export const Route = createLazyFileRoute('/_private/tools/$package/$id/')({
  component: ToolEntry,
})
