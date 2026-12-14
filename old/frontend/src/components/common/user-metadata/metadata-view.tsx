import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { liveMetadataGroups, metadataDisplayValue } from '#/lib/user-metadata'
import type {
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserMetadataValuesResponse,
} from '@lowcodejs/shared'

/**
 * The metadata values of an account in read mode: a card per live group, with
 * the fields the group defines (the value of a removed field does not show).
 */
export function MetadataView({
  groups,
  values,
}: {
  readonly groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
  readonly values: AdministratorUserMetadataValuesResponse | undefined
}): React.JSX.Element | null {
  const live = liveMetadataGroups(groups)
  if (live.length === 0) return null

  return (
    <>
      {live.map((group) => (
        <Card
          key={group.slug}
          data-testid={`metadata-view-${group.slug}`}
        >
          <CardHeader>
            <CardTitle>{group.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescriptionList className="sm:grid-cols-2">
              {group.fields.map((field) => (
                <DescriptionItem
                  key={field.slug}
                  label={field.name}
                  data-testid={`metadata-view-${group.slug}-${field.slug}`}
                >
                  {metadataDisplayValue(
                    field,
                    values?.[group.slug]?.[field.slug],
                  )}
                </DescriptionItem>
              ))}
            </DescriptionList>
          </CardContent>
        </Card>
      ))}
    </>
  )
}
