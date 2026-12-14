import {
  FieldNameSkeleton,
  FieldSelectSkeleton,
} from '#/components/common/table-form-skeleton'
import { Skeleton } from '#/components/ui/skeleton'

/** The four field switches. */
export function FieldTogglesSkeleton(): React.JSX.Element {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex flex-row items-center justify-between rounded-lg border p-3"
        >
          <div className="flex flex-col gap-0.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-6 w-11 rounded-full" />
        </div>
      ))}
    </>
  )
}

export function CreateFieldSkeleton(): React.JSX.Element {
  return (
    <section className="flex flex-col gap-4 p-4">
      <FieldNameSkeleton />
      <FieldSelectSkeleton titleWidth="w-10" />
      <FieldTogglesSkeleton />
    </section>
  )
}
