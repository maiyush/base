import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'

/** Label and field of each form row: slug, name, description, permissions. */
const FIELD_SKELETONS = [
  { name: 'slug', label: 'w-32', input: 'h-8' },
  { name: 'name', label: 'w-12', input: 'h-8' },
  { name: 'description', label: 'w-32', input: 'h-20' },
  { name: 'permissions', label: 'w-24', input: 'h-10' },
] as const

export function GroupFieldsUpdateSkeleton(): React.JSX.Element {
  return (
    <FieldGroup className="gap-4 p-4">
      {FIELD_SKELETONS.map((field) => (
        <Field key={field.name}>
          <FieldTitle>
            <Skeleton className={'h-4 '.concat(field.label)} />
          </FieldTitle>
          <Skeleton className={field.input.concat(' w-full rounded-md')} />
        </Field>
      ))}

      {/* Button */}
      <Field className="inline-flex justify-end flex-1 items-end">
        <Skeleton className="h-10 w-full max-w-3xs rounded-md" />
      </Field>
    </FieldGroup>
  )
}
