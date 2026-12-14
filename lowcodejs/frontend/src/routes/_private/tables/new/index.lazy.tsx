import { createLazyFileRoute } from '@tanstack/react-router'

import { TableNewChoice } from '../-components/new-choice'

export const Route = createLazyFileRoute('/_private/tables/new/')({
  component: TableNewChoice,
})
