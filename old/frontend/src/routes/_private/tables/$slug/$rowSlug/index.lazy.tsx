import { createLazyFileRoute } from '@tanstack/react-router'

import { RowSlugResolver } from '../-components/row-slug-resolver'

export const Route = createLazyFileRoute('/_private/tables/$slug/$rowSlug/')({
  component: RowSlugResolver,
})
