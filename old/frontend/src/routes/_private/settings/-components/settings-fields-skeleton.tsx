import { Card, CardContent, CardHeader } from '#/components/ui/card'
import { Field, FieldTitle } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Skeleton } from '#/components/ui/skeleton'

/** Card with title and description as skeleton; the title width varies. */
function SkeletonCard({
  titleWidth,
  contentClassName,
  children,
}: {
  readonly titleWidth: string
  readonly contentClassName?: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <Skeleton className={`h-6 ${titleWidth}`} />
        <Skeleton className="h-4 w-full max-w-md" />
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  )
}

/** Label and disabled input; `addon` draws the icon on the right. */
function SkeletonInputField({
  titleWidth,
  addon = false,
}: {
  readonly titleWidth: string
  readonly addon?: boolean
}): React.JSX.Element {
  return (
    <Field>
      <FieldTitle>
        <Skeleton className={`h-4 ${titleWidth}`} />
      </FieldTitle>
      <InputGroup>
        <InputGroupInput
          disabled
          className="opacity-50"
        />
        {addon && (
          <InputGroupAddon>
            <Skeleton className="size-5 rounded" />
          </InputGroupAddon>
        )}
      </InputGroup>
    </Field>
  )
}

export function UpdateSettingFormSkeleton(): React.JSX.Element {
  return (
    <section className="flex flex-col gap-4 p-4">
      {/* System language */}
      <SkeletonCard titleWidth="w-48">
        <Field>
          <FieldTitle>
            <Skeleton className="h-4 w-32" />
          </FieldTitle>
          <Skeleton className="h-10 w-full max-w-xs rounded-md" />
        </Field>
      </SkeletonCard>

      {/* Logos */}
      <SkeletonCard
        titleWidth="w-32"
        contentClassName="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1].map((index) => (
            <Field key={index}>
              <FieldTitle>
                <Skeleton className="h-4 w-24" />
              </FieldTitle>
              <Skeleton className="h-32 w-full rounded-md" />
            </Field>
          ))}
        </div>
      </SkeletonCard>

      {/* File upload */}
      <SkeletonCard
        titleWidth="w-48"
        contentClassName="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonInputField
            titleWidth="w-40"
            addon
          />
          <SkeletonInputField
            titleWidth="w-40"
            addon
          />
        </div>
        <SkeletonInputField titleWidth="w-48" />
      </SkeletonCard>

      {/* Pagination */}
      <SkeletonCard titleWidth="w-32">
        <Field>
          <FieldTitle>
            <Skeleton className="h-4 w-32" />
          </FieldTitle>
          <Skeleton className="h-4 w-full max-w-md mb-2" />
          <Skeleton className="h-10 w-full max-w-xs rounded-md" />
        </Field>
      </SkeletonCard>

      {/* Database */}
      <SkeletonCard titleWidth="w-48">
        <SkeletonInputField
          titleWidth="w-32"
          addon
        />
      </SkeletonCard>

      {/* Email */}
      <SkeletonCard
        titleWidth="w-48"
        contentClassName="flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonInputField titleWidth="w-24" />
          <SkeletonInputField titleWidth="w-24" />
        </div>
        <SkeletonInputField titleWidth="w-32" />
        <SkeletonInputField
          titleWidth="w-32"
          addon
        />
      </SkeletonCard>

      {/* Button */}
      <Field className="inline-flex justify-end flex-1 items-end">
        <Skeleton className="h-10 w-full max-w-3xs rounded-md" />
      </Field>
    </section>
  )
}
