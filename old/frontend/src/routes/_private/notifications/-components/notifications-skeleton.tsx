import { Skeleton } from '#/components/ui/skeleton'

/**
 * The notification page while its list loads: title, tabs and the rows, the
 * same size as the final screen.
 */
export function NotificationsSkeleton(): React.JSX.Element {
  return (
    <div
      data-slot="notifications-skeleton"
      aria-busy="true"
      className="flex flex-col gap-4 p-4"
    >
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-9 w-56" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="flex items-start gap-3 rounded-md border px-4 py-3"
          >
            <Skeleton className="mt-1 size-2 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
