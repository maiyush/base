import { PencilIcon, PlusIcon } from '@phosphor-icons/react'
import type React from 'react'

import { EmptyState } from '#/components/common/empty-state'
import { MoveButtons } from '#/components/common/move-buttons'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useUserMetadataFieldUpdateMutation } from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { FIELD_TYPE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
} from '@lowcodejs/shared'

import {
  MetadataFieldCreateDialog,
  MetadataFieldEditDialog,
} from './field-dialog'
import { MetadataFieldDeleteButton } from './group-actions'

function typeLabel(field: AdministratorUserMetadataFieldShowResponse): string {
  return (
    FIELD_TYPE_OPTIONS.find((option) => option.value === field.type)?.label ??
    field.type
  )
}

/**
 * The fields of the group: the order here is the order of the forms. Moving is
 * a `PATCH` with the new position.
 */
export function MetadataGroupFieldsPanel({
  group,
}: {
  readonly group: AdministratorUserMetadataGroupShowResponse
}): React.JSX.Element {
  const move = useUserMetadataFieldUpdateMutation({
    async onSuccess(_saved, _variables, _context, { client }) {
      await client.invalidateQueries({
        queryKey: queryKeys.userMetadataGroups.all,
      })
    },
  })

  return (
    <section
      className="flex flex-col gap-4 p-4"
      data-testid="metadata-group-fields"
    >
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          {m.user_metadata_fields_panel_title()}
        </h2>
        <MetadataFieldCreateDialog
          group={group}
          render={
            <Button
              type="button"
              size="sm"
              data-testid="metadata-field-create-btn"
            >
              <PlusIcon data-icon="inline-start" />
              <span>{m.user_metadata_fields_panel_new_field()}</span>
            </Button>
          }
        />
      </header>

      {group.fields.length === 0 && (
        <EmptyState data-testid="metadata-group-fields-empty">
          <EmptyHeader>
            <EmptyTitle>
              {m.user_metadata_fields_panel_empty_title()}
            </EmptyTitle>
            <EmptyDescription>
              {m.user_metadata_fields_panel_empty_description()}
            </EmptyDescription>
          </EmptyHeader>
        </EmptyState>
      )}

      {group.fields.length > 0 && (
        <ul
          className="flex flex-col divide-y rounded-lg border"
          data-testid="metadata-group-fields-list"
        >
          {group.fields.map((field, index) => (
            <li
              key={field.slug}
              className="flex flex-wrap items-center gap-2 p-3"
              data-testid={`metadata-field-row-${field.slug}`}
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{field.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {field.slug}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <Badge variant="outline">{typeLabel(field)}</Badge>
                {field.required && (
                  <Badge variant="secondary">
                    {m.user_metadata_fields_panel_required_badge()}
                  </Badge>
                )}
                {field.permissions.selfEdit && (
                  <Badge variant="secondary">
                    {m.user_metadata_fields_panel_self_edit_badge()}
                  </Badge>
                )}
              </div>

              <div className="flex items-center">
                <MoveButtons
                  item={field.name}
                  index={index}
                  count={group.fields.length}
                  disabled={move.isPending}
                  onMove={(step) =>
                    move.mutate({
                      _id: group._id,
                      slug: field.slug,
                      position: index + step,
                    })
                  }
                />
                <MetadataFieldEditDialog
                  group={group}
                  field={field}
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={m.user_metadata_fields_panel_edit_label({
                        name: field.name,
                      })}
                      data-testid={`metadata-field-edit-btn-${field.slug}`}
                    >
                      <PencilIcon />
                    </Button>
                  }
                />
                <MetadataFieldDeleteButton
                  group={group}
                  field={field}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
