import React from 'react'

import { Skeleton } from '#/components/ui/skeleton'

export function TableFieldsDetailSkeleton(): React.JSX.Element {
  return (
    <section className="flex flex-col gap-4 p-4">
      <Skeleton className="h-32 w-full" /> {/* Logo */}
      <Skeleton className="h-10 w-full" /> {/* Name */}
      <Skeleton className="h-24 w-full" /> {/* Description */}
      <Skeleton className="h-16 w-full" /> {/* Style */}
      <Skeleton className="h-10 w-full" /> {/* Visibility */}
      <Skeleton className="h-10 w-full" /> {/* Collaboration */}
      <Skeleton className="h-10 w-full" /> {/* Button */}
    </section>
  )
}
