import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Skeleton } from '#/components/ui/skeleton'

export function UserFieldsUpdateSkeleton(): React.JSX.Element {
  return (
    <FieldGroup className="gap-4 p-4">
      {/* Name field */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-12" />
        </FieldTitle>
        <InputGroup>
          <InputGroupInput
            disabled
            className="opacity-50"
          />
          <InputGroupAddon>
            <Skeleton className="size-5 rounded" />
          </InputGroupAddon>
        </InputGroup>
      </Field>

      {/* Email field */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-16" />
        </FieldTitle>
        <InputGroup>
          <InputGroupInput
            disabled
            className="opacity-50"
          />
          <InputGroupAddon>
            <Skeleton className="size-5 rounded" />
          </InputGroupAddon>
        </InputGroup>
      </Field>

      {/* Password field */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-32" />
        </FieldTitle>
        <InputGroup>
          <InputGroupInput
            disabled
            className="opacity-50"
          />
          <InputGroupAddon align="inline-end">
            <Skeleton className="size-5 rounded" />
          </InputGroupAddon>
        </InputGroup>
      </Field>

      {/* Status field */}
      <div className="flex flex-row items-center justify-between rounded-lg border p-3">
        <div className="flex flex-col gap-0.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-64" />
        </div>
        <div className="inline-flex items-center gap-2">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-6 w-11 rounded-full" />
          <Skeleton className="h-3 w-10" />
        </div>
      </div>

      {/* Group field */}
      <Field>
        <FieldTitle>
          <Skeleton className="h-4 w-16" />
        </FieldTitle>
        <Skeleton className="h-10 w-full rounded-md" />
      </Field>

      {/* Button */}
      <Field className="inline-flex justify-end flex-1 items-end">
        <Skeleton className="h-10 w-full max-w-3xs rounded-md" />
      </Field>
    </FieldGroup>
  )
}
