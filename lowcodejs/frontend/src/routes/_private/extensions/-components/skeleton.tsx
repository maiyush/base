import React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Skeleton } from '#/components/ui/skeleton'
import { m } from '#/paraglide/messages.js'

export function ExtensionsPageSkeleton(): React.JSX.Element {
  return (
    <PageShell>
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.extensions_skeleton_extensions()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>
      <PageShellContent className="flex flex-col p-4 gap-4">
        <Skeleton className="h-4 w-24" />
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton
              key={i}
              className="h-44 w-full rounded-xl"
            />
          ))}
        </div>
      </PageShellContent>
    </PageShell>
  )
}
