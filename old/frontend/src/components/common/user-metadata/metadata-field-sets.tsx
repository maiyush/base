import { useFormContext } from 'react-hook-form'

import { renderRowFormField } from '#/components/common/dynamic-field/render-row-form-field'
import { FieldGroup, FieldLegend, FieldSet } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { getFieldContainerProps } from '#/lib/table'
import {
  editableMetadataFields,
  liveMetadataGroups,
  metadataFieldPath,
  metadataFieldToField,
} from '#/lib/user-metadata'
import type { MetadataFormValues } from '#/lib/user-metadata'
import type { AdministratorUserMetadataGroupShowResponse } from '@lowcodejs/shared'

/**
 * One `FieldSet` per metadata group, with the fields the group defines
 * (decision #44). Reads the form from the caller's `FormProvider`: the
 * react-hook-form `Control` is invariant, so it does not go by prop.
 *
 * With `selfEditOnly` (the owner on their own profile) a field without
 * `selfEdit` shows locked: the server ignores what comes from it.
 */
export function MetadataFieldSets({
  groups,
  selfEditOnly = false,
  disabled = false,
}: {
  readonly groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
  readonly selfEditOnly?: boolean
  readonly disabled?: boolean
}): React.JSX.Element | null {
  const form = useFormContext<MetadataFormValues>()
  const live = liveMetadataGroups(groups)
  if (live.length === 0) return null

  return (
    <>
      {live.map((group) => {
        const editable = new Set(
          editableMetadataFields(group, selfEditOnly).map(
            (field) => field.slug,
          ),
        )

        return (
          <FieldSet
            key={group.slug}
            className="gap-4"
            data-testid={`metadata-group-${group.slug}`}
          >
            <FieldLegend>{group.name}</FieldLegend>
            <FieldGroup className="flex-row flex-wrap gap-4">
              {group.fields.map((field) => (
                <div
                  key={field.slug}
                  {...getFieldContainerProps(field.widthInForm)}
                >
                  <AppField
                    name={metadataFieldPath(group, field)}
                    control={form.control}
                  >
                    {renderRowFormField(metadataFieldToField(field), {
                      tableSlug: '',
                      disabled: disabled || !editable.has(field.slug),
                    })}
                  </AppField>
                </div>
              ))}
            </FieldGroup>
          </FieldSet>
        )
      })}
    </>
  )
}
