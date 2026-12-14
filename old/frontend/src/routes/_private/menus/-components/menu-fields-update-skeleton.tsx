import {
  Field,
  FieldGroup,
  FieldRequiredMark,
  FieldTitle,
} from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'
import { m } from '#/paraglide/messages.js'

export function MenuFieldsUpdateSkeleton(): React.JSX.Element {
  return (
    <FieldGroup className="gap-4 p-4">
      <Field>
        <FieldTitle>
          {m.common_name()} <FieldRequiredMark />
        </FieldTitle>
        <Skeleton className="h-10 w-full" />
      </Field>

      <Field>
        <FieldTitle>
          {m.common_type()} <FieldRequiredMark />
        </FieldTitle>
        <Skeleton className="h-10 w-full" />
      </Field>

      {/* Conditional field (Table, HTML, or URL) */}
      <Field>
        <FieldTitle>
          {m.menus_menu_fields_update_skeleton_specific_field()}
        </FieldTitle>
        <Skeleton className="h-10 w-full" />
      </Field>

      <Field>
        <FieldTitle>
          {m.menus_menu_fields_update_skeleton_parent_menu()}
        </FieldTitle>
        <Skeleton className="h-10 w-full" />
      </Field>

      {/* Save button */}
      <Field className="inline-flex justify-end flex-1 items-end">
        <Skeleton className="h-10 w-24" />
      </Field>
    </FieldGroup>
  )
}
