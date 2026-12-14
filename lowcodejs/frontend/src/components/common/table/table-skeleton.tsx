import React from 'react'

import { Skeleton } from '#/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { cn } from '#/lib/cn'

type DataTableSkeletonCellProps = {
  readonly width: string
  readonly height?: string
  readonly rounded?: string
  readonly className?: string
}

export function DataTableSkeletonCell({
  width,
  height = 'h-4',
  rounded,
  className,
}: DataTableSkeletonCellProps): React.JSX.Element {
  return (
    <TableCell data-slot="data-table-skeleton-cell">
      <Skeleton className={cn(height, width, rounded, className)} />
    </TableCell>
  )
}

export function DataTableSkeletonActionCell(): React.JSX.Element {
  return (
    <TableCell data-slot="data-table-skeleton-action-cell">
      <Skeleton className="size-8 rounded-md" />
    </TableCell>
  )
}

type DataTableSkeletonProps = {
  readonly headers: ReadonlyArray<string>
  readonly children: React.ReactNode
  readonly rows?: number
  readonly className?: string
}

export function DataTableSkeleton({
  headers,
  children,
  rows = 10,
  className,
}: DataTableSkeletonProps): React.JSX.Element {
  return (
    <Table
      data-slot="data-table-skeleton"
      className={className}
    >
      <TableHeader className="sticky top-0 bg-background z-sticky">
        <TableRow>
          {headers.map((head) => (
            <TableHead key={head}>
              <span>{head}</span>
            </TableHead>
          ))}
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }).map((_, index) => (
          <TableRow key={index}>{children}</TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
