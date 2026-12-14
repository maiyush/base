import {
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  FieldNameSkeleton,
  FieldSelectSkeleton,
} from '#/components/common/table-form-skeleton'
import { Field } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'

import { FieldTogglesSkeleton } from './field-create-skeleton'

export function FieldDetailSkeleton(): React.JSX.Element {
  return (
    <PageShell>
      <PageShellHeader borderBottom={false}>
        <div className="flex items-center gap-2">
          <Skeleton className="size-8" />
          <Skeleton className="h-6 w-40" />
        </div>
      </PageShellHeader>

      <PageShellContent>
        <section className="flex flex-col gap-4 p-4">
          <FieldNameSkeleton />
          <FieldSelectSkeleton titleWidth="w-10" />
          <FieldSelectSkeleton titleWidth="w-16" />
          <FieldTogglesSkeleton />

          <Field className="inline-flex justify-end flex-1 items-end">
            <Skeleton className="h-10 w-full max-w-3xs rounded-md" />
          </Field>
        </section>
      </PageShellContent>
    </PageShell>
  )
}
