import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React, { Suspense } from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellFooter,
  PageShellHeader,
} from '#/components/common/page-shell'
import { RichText } from '#/components/common/rich-editor/lazy'
import { pageQueryOptions } from '#/integrations/tanstack-query/queries/menu'

import { PageSkeleton } from './skeleton'

const route = getRouteApi('/_private/pages/$slug/')

/**
 * The component lives here, not in `$slug.tsx`.
 *
 * The `.lazy.tsx` was empty and the `component` sat in the eager file, so the
 * rich text reader (`RichText`, Tiptap static renderer) was
 * dragged into the route tree chunk, which every navigation downloads.
 */

export function PageView(): React.JSX.Element {
  const { slug } = route.useParams()

  const { data: page } = useSuspenseQuery(pageQueryOptions(slug))

  return (
    <PageShell data-testid="custom-page">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle className="text-2xl">
            {page?.name ?? ''}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent>
        <Suspense fallback={<PageSkeleton />}>
          <RichText content={page?.html ?? ''} />
        </Suspense>
      </PageShellContent>

      <PageShellFooter />
    </PageShell>
  )
}
