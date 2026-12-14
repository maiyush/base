import {
  PageShell,
  PageShellContent,
  PageShellFooter,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Skeleton } from '#/components/ui/skeleton'

export function PageSkeleton(): React.JSX.Element {
  return (
    <PageShell>
      <PageShellHeader>
        <Skeleton className="h-8 w-48" />
      </PageShellHeader>

      <PageShellContent className="p-4 flex flex-col gap-3">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-5/6" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-5/6" />
      </PageShellContent>

      <PageShellFooter />
    </PageShell>
  )
}
