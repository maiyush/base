import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'

export function UpdateProfileFormSkeleton(): React.JSX.Element {
  return (
    <FieldGroup className="gap-4 p-4">
      {/* Name */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-12" />
        </FieldTitle>
        <Skeleton className="h-8 w-full rounded-md" />
      </Field>

      {/* Email */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-12" />
        </FieldTitle>
        <Skeleton className="h-8 w-full rounded-md" />
      </Field>

      {/* Group (read-only card) */}
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <div className="rounded-lg border p-4 bg-muted/50">
          <Skeleton className="h-5 w-48 mb-2" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
      </div>

      {/* Switch Change Password */}
      <div className="flex flex-row items-center justify-between rounded-lg border p-4">
        <div className="flex flex-col gap-0.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-64" />
        </div>
        <Skeleton className="h-6 w-11 rounded-full" />
      </div>

      {/* Button */}
      <Field className="inline-flex justify-end flex-1 items-end">
        <Skeleton className="h-10 w-full max-w-3xs rounded-md" />
      </Field>
    </FieldGroup>
  )
}
