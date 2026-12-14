import type React from 'react'

import { Skeleton } from '#/components/ui/skeleton'

/**
 * The skeleton of steps 2 to 4, which is the file analysis time — the only
 * long wait of the wizard, because the backend rereads the whole spreadsheet on every sheet
 * or header row switch.
 */
export function FileImportSkeleton(): React.JSX.Element {
  return (
    <div
      data-slot="file-import-skeleton"
      data-testid="file-import-skeleton"
      className="flex flex-col gap-4 p-4 lg:flex-row"
    >
      <div className="flex w-full shrink-0 flex-col gap-3 lg:w-1/4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-full" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    </div>
  )
}
