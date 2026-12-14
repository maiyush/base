import {
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Skeleton } from '#/components/ui/skeleton'

type MetaRowsDetailSkeletonProps = {
  /** How many label/value rows to draw before the JSON block. */
  readonly rows: number
}

/**
 * The skeleton of a detail screen made of `MetaRow` plus a JSON block: the
 * audit log and the error log. Both routes spelled it out, and the only
 * difference was the row count.
 */
export function MetaRowsDetailSkeleton({
  rows,
}: MetaRowsDetailSkeletonProps): React.JSX.Element {
  return (
    <PageShell>
      <PageShellHeader borderBottom={false}>
        <div className="flex items-center gap-2">
          <Skeleton className="size-8" />
          <Skeleton className="h-6 w-40" />
        </div>
      </PageShellHeader>

      <PageShellContent>
        <section className="flex flex-col gap-3 p-4">
          <div className="rounded-md border bg-muted/30">
            {Array.from({ length: rows }).map((_, index) => (
              <div
                key={index}
                className="grid grid-cols-[140px_1fr] gap-3 border-b border-border/60 px-3 py-2 last:border-b-0"
              >
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-56" />
              </div>
            ))}
          </div>

          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-40 w-full rounded-md" />
        </section>
      </PageShellContent>
    </PageShell>
  )
}
