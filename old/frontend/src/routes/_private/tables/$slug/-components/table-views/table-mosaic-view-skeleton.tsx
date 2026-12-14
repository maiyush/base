import { Card, CardContent } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'

export function TableMosaicViewSkeleton(): React.JSX.Element {
  return (
    <div className="p-4 gap-x-4 columns-1 sm:columns-2 lg:columns-3 xl:columns-4">
      {Array.from({ length: 12 }).map((_, i) => {
        const imgHeight = 120 + (i % 5) * 30 // Pinterest-like variation

        return (
          <Card
            key={i}
            className="mb-4 break-inside-avoid"
          >
            <Skeleton
              className="w-full"
              style={{ height: imgHeight }}
            />

            <CardContent className="p-3 flex flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-4/6" />
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
