import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/cn'

/** Name field: label and input with icon. */
export function FieldNameSkeleton(): React.JSX.Element {
  return (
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
  )
}

/** Label and select (Type, Format, Template); the label width varies. */
export function FieldSelectSkeleton({
  titleWidth,
}: {
  readonly titleWidth: string
}): React.JSX.Element {
  return (
    <Field>
      <FieldTitle>
        <Skeleton className={cn('h-4', titleWidth)} />
      </FieldTitle>
      <Skeleton className="h-10 w-full rounded-md" />
    </Field>
  )
}

/** Skeleton of the clone table form: name with addon + the template select. */
export function TableFormSkeleton(): React.JSX.Element {
  return (
    <FieldGroup className="gap-4 p-4">
      <FieldNameSkeleton />
      <FieldSelectSkeleton titleWidth="w-16" />
    </FieldGroup>
  )
}
