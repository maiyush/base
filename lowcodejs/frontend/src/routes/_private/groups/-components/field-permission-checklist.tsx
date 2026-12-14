import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldRequiredMark,
  FieldSet,
} from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { Skeleton } from '#/components/ui/skeleton'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { permissionsQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { AREA_CAPABILITY, TABLE_PERMISSION } from '#/lib/entity'
import {
  PERMISSION_DESCRIPTION_MAPPER,
  PERMISSION_LABEL_MAPPER,
} from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { AdministratorPermissionShowResponse } from '@lowcodejs/shared'

type PermissionArea = {
  readonly id: string
  readonly title: string
  readonly slugs: ReadonlyArray<string>
}

/**
 * The checklist areas, in screen order. Inside each area the order is the one of
 * `slugs`; whatever the API returns outside these falls into "Outras", so a
 * new backend capability does not vanish from the screen.
 */
const PERMISSION_AREAS: ReadonlyArray<PermissionArea> = [
  {
    id: 'administracao',
    get title(): string {
      return m.groups_permission_area_administration()
    },
    slugs: [
      AREA_CAPABILITY.MANAGE_USERS,
      AREA_CAPABILITY.MANAGE_USER_GROUPS,
      AREA_CAPABILITY.MANAGE_MENU,
      AREA_CAPABILITY.MANAGE_SETTINGS,
      AREA_CAPABILITY.MANAGE_WORKSPACE,
      AREA_CAPABILITY.MANAGE_PLUGINS,
      AREA_CAPABILITY.MANAGE_TOOLS,
    ],
  },
  {
    id: 'tabelas',
    get title(): string {
      return m.groups_permission_area_tables()
    },
    slugs: [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.CREATE_TABLE,
      TABLE_PERMISSION.UPDATE_TABLE,
      TABLE_PERMISSION.REMOVE_TABLE,
    ],
  },
  {
    id: 'campos',
    get title(): string {
      return m.groups_permission_area_fields()
    },
    slugs: [
      TABLE_PERMISSION.VIEW_FIELD,
      TABLE_PERMISSION.CREATE_FIELD,
      TABLE_PERMISSION.UPDATE_FIELD,
      TABLE_PERMISSION.REMOVE_FIELD,
    ],
  },
  {
    id: 'registros',
    get title(): string {
      return m.groups_permission_area_rows()
    },
    slugs: [
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
      TABLE_PERMISSION.UPDATE_ROW,
      TABLE_PERMISSION.REMOVE_ROW,
      TABLE_PERMISSION.EXPORT_ROW_CSV,
      TABLE_PERMISSION.IMPORT_ROW_CSV,
    ],
  },
  {
    id: 'ferramentas',
    get title(): string {
      return m.groups_permission_area_tools()
    },
    slugs: [
      AREA_CAPABILITY.USE_CLONE_TABLE,
      AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT,
      AREA_CAPABILITY.USE_TEST_DATA_GENERATOR,
      AREA_CAPABILITY.USE_INSTALLATION_IMPORT,
      AREA_CAPABILITY.USE_BPM_MODELER,
    ],
  },
  {
    id: 'recursos',
    get title(): string {
      return m.groups_permission_area_resources()
    },
    slugs: [AREA_CAPABILITY.MANAGE_CHAT, AREA_CAPABILITY.USE_PASSWORD_VAULT],
  },
]

const KNOWN_SLUGS = new Set(PERMISSION_AREAS.flatMap((area) => area.slugs))

type PermissionGroup = {
  readonly id: string
  readonly title: string
  readonly permissions: ReadonlyArray<AdministratorPermissionShowResponse>
}

function groupPermissions(
  permissions: ReadonlyArray<AdministratorPermissionShowResponse>,
): Array<PermissionGroup> {
  const groups: Array<PermissionGroup> = PERMISSION_AREAS.map((area) => ({
    id: area.id,
    title: area.title,
    permissions: area.slugs.flatMap((slug) =>
      permissions.filter((permission) => permission.slug === slug),
    ),
  }))
  groups.push({
    id: 'outras',
    title: m.groups_permission_area_others(),
    permissions: permissions.filter(
      (permission) => !KNOWN_SLUGS.has(permission.slug),
    ),
  })
  return groups.filter((group) => group.permissions.length > 0)
}

/** The permission label: the pt-BR map one, or the name the API sent. */
export function permissionLabel(
  permission: AdministratorPermissionShowResponse,
): string {
  return PERMISSION_LABEL_MAPPER[permission.slug]?.() ?? permission.name
}

function permissionDescription(
  permission: AdministratorPermissionShowResponse,
): string | null {
  return (
    PERMISSION_DESCRIPTION_MAPPER[permission.slug]?.() ?? permission.description
  )
}

type FieldPermissionChecklistProps = {
  readonly label: string
  readonly disabled?: boolean
  readonly required?: boolean
}

/**
 * The group capabilities as a checklist, grouped by area. Each area has
 * its own "Todas" (tri-state) and the "N de M" count; the field value
 * is still the list of permission `_id`s, as in the multi-select it
 * replaces.
 */
export function FieldPermissionChecklist({
  label,
  disabled = false,
  required,
}: FieldPermissionChecklistProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId, describedBy } = useFieldValidation<
    Array<string>
  >('FieldPermissionChecklist')
  const { data, status } = useQuery(permissionsQueryOptions())

  const groups = groupPermissions(data ?? [])
  const selected = new Set(field.value ?? [])
  const total = groups.reduce((sum, group) => sum + group.permissions.length, 0)

  function toggle(ids: ReadonlyArray<string>, checked: boolean): void {
    const next = new Set(selected)
    for (const id of ids) {
      if (checked) next.add(id)
      if (!checked) next.delete(id)
    }
    field.onChange([...next])
    // A checkbox has no blur of its own for `onTouched`: without this "Pelo menos uma
    // permissao" only showed on submit.
    field.onBlur()
  }

  return (
    <FieldSet
      data-slot="field-permission-checklist"
      data-testid="field-permission-checklist"
      data-invalid={isInvalid}
      aria-describedby={describedBy}
      className="gap-3"
    >
      <FieldLegend
        variant="label"
        className="mb-0"
      >
        {label} {required && <FieldRequiredMark />}
      </FieldLegend>
      {status === 'success' && (
        <FieldDescription data-testid="permission-checklist-count">
          {m.groups_field_permission_checklist_selected({
            size: selected.size,
            total,
          })}
        </FieldDescription>
      )}

      {status === 'pending' && (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {status === 'error' && (
        <Alert variant="destructive">
          <AlertDescription>
            {m.groups_field_permission_checklist_could_not_load_permissions()}
          </AlertDescription>
        </Alert>
      )}

      {status === 'success' && (
        <div className="grid gap-3 md:grid-cols-2">
          {groups.map((group) => (
            <PermissionAreaGroup
              key={group.id}
              group={group}
              fieldName={field.name}
              selected={selected}
              disabled={disabled}
              onToggle={toggle}
            />
          ))}
        </div>
      )}

      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </FieldSet>
  )
}

type PermissionAreaGroupProps = {
  readonly group: PermissionGroup
  readonly fieldName: string
  readonly selected: ReadonlySet<string>
  readonly disabled: boolean
  readonly onToggle: (ids: ReadonlyArray<string>, checked: boolean) => void
}

function PermissionAreaGroup({
  group,
  fieldName,
  selected,
  disabled,
  onToggle,
}: PermissionAreaGroupProps): React.JSX.Element {
  const ids = group.permissions.map((permission) => permission._id)
  const count = ids.filter((id) => selected.has(id)).length
  const allChecked = count === ids.length
  const someChecked = count > 0 && !allChecked
  const allId = `${fieldName}-${group.id}-todas`

  return (
    <div className="rounded-lg border p-3">
      <FieldSet
        data-testid={`permission-area-${group.id}`}
        className="gap-2"
      >
        <FieldLegend
          variant="label"
          className="mb-1 flex w-full items-center justify-between gap-2"
        >
          <span>{group.title}</span>
          <span
            data-testid={`permission-area-${group.id}-count`}
            className="text-muted-foreground text-xs font-normal tabular-nums"
          >
            {m.groups_field_permission_checklist_of({
              count,
              count2: ids.length,
            })}
          </span>
        </FieldLegend>

        <Field
          orientation="horizontal"
          data-disabled={disabled}
        >
          <Checkbox
            id={allId}
            data-testid={`permission-area-${group.id}-all`}
            checked={allChecked}
            indeterminate={someChecked}
            disabled={disabled}
            onCheckedChange={(checked) => onToggle(ids, checked === true)}
          />
          <FieldLabel
            htmlFor={allId}
            className="font-normal"
          >
            {m.groups_field_permission_checklist_all()}
            <span className="sr-only">
              {' '}
              {m.groups_field_permission_checklist_permissions({
                title: group.title,
              })}
            </span>
          </FieldLabel>
        </Field>
        <Separator />

        {group.permissions.map((permission) => {
          const id = `${fieldName}-${permission._id}`
          const description = permissionDescription(permission)
          let descriptionId: string | undefined
          if (description) descriptionId = `${id}-descricao`

          return (
            <Field
              key={permission._id}
              orientation="horizontal"
              data-disabled={disabled}
            >
              <Checkbox
                id={id}
                checked={selected.has(permission._id)}
                disabled={disabled}
                aria-describedby={descriptionId}
                onCheckedChange={(checked) =>
                  onToggle([permission._id], checked === true)
                }
              />
              <FieldContent>
                <FieldLabel htmlFor={id}>
                  {permissionLabel(permission)}
                </FieldLabel>
                {description && (
                  <FieldDescription id={descriptionId}>
                    {description}
                  </FieldDescription>
                )}
              </FieldContent>
            </Field>
          )
        })}
      </FieldSet>
    </div>
  )
}
