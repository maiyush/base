import React, { Suspense } from 'react'

import { NotFoundPage } from '#/components/common/not-found-page'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Spinner } from '#/components/ui/spinner'
import type { ActiveExtension } from '#/integrations/tanstack-query/queries/extension'
import type { ExtensionEntryType } from '#/lib/extensions-registry'

import { lazyExtensionEntry } from './extension-slot'

type ExtensionEntryPageProps = {
  readonly pkg: string
  readonly id: string
  readonly kind: Extract<ExtensionEntryType, 'modules' | 'tools'>
  /**
   * The extension already resolved by the route. Each route queries **its own** list: the
   * module one reads `/extensions/active` (only what is on), the tool one reads
   * `/extensions` (MASTER, includes disabled ones). What this page does is the rest:
   * 404 when not found, and the entry lazy import when found.
   */
  readonly extension: ActiveExtension | undefined
  readonly loadingTitle: string
}

export function ExtensionEntryPage({
  pkg,
  id,
  kind,
  extension,
  loadingTitle,
}: ExtensionEntryPageProps): React.JSX.Element {
  const LazyEntry = lazyExtensionEntry(pkg, kind, id, NotFoundPage)

  if (!extension) {
    return <NotFoundPage />
  }

  return (
    <Suspense
      fallback={
        <PageShell>
          <PageShellHeader>
            <PageHeader>
              <PageHeaderTitle>{loadingTitle}</PageHeaderTitle>
            </PageHeader>
          </PageShellHeader>
          <PageShellContent className="p-4 flex items-center justify-center">
            <Spinner />
          </PageShellContent>
        </PageShell>
      }
    >
      {/* eslint-disable-next-line react-hooks/static-components -- module-level component from the lazyExtensionEntry cache, one identity per extension (the doc's 'reference existing component'); the lint cannot see through the call */}
      <LazyEntry />
    </Suspense>
  )
}
