import { FileTextIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useWatch } from 'react-hook-form'

import {
  FieldFilePreview,
  FieldFileUpload,
  FieldOwnerSelect,
  FieldTableMembers,
  FieldText,
  FieldTextarea,
  TableLayoutFieldSelect,
  TableOrderSelectField,
  TableStyleSelectField,
} from '#/components/common/dynamic-table'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import { PermissionBindingSelect } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { TableCell, TableRow } from '#/components/ui/table'
import { useTablePermission } from '#/hooks/use-table-permission'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { FIELD_TYPE, TABLE_STYLE } from '#/lib/entity'
import {
  PERMISSION_DESCRIPTION_MAPPER,
  PERMISSION_LABEL_MAPPER,
} from '#/lib/labels'
import {
  COLLABORATION_PRESET,
  COLLABORATION_PRESET_LABEL,
  COLLABORATION_PRESET_OPTIONS,
  applyCollaborationPreset,
  detectCollaborationPreset,
} from '#/lib/table-permission-presets'
import { getAllowedTableStyles } from '#/lib/table-style'
import { m } from '#/paraglide/messages.js'
import { TABLE_PROFILE, objectId, tableName, z } from '@lowcodejs/shared'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  Infer,
  LayoutFields,
  PermissionBinding,
  ValueOf,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { TablePermissionGroups } from './table-permission-groups'

const ORDER_EXCLUDED_FIELD_TYPES: ReadonlySet<string> = new Set([
  FIELD_TYPE.IDENTIFIER,
  FIELD_TYPE.STATUS,
  FIELD_TYPE.TRASHED_AT,
  // A field that is not a scalar value does not sort either.
  FIELD_TYPE.FIELD_GROUP,
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
  FIELD_TYPE.FILE,
])

/**
 * The table detail screen; the body is `WorkspaceTableUpdateValidator`.
 *
 * It differs from the request body in `logoFile` (from the file picker, which
 * never travels in the body), in the layout roles held as the selects draw them
 * (`null` when none) and in offering the nine views, against the three of the
 * create screen. No `.default()` on any field: the initial value comes from
 * `defaultValues`.
 */
export const TableDetailFormValidator = z.object({
  name: tableName(),
  slug: FormSchema.text(),
  description: FormSchema.text(2048).optional(),
  style: z.enum(TABLE_STYLE),
  logo: FormSchema.nullableText(2048),
  logoFile: FormSchema.fileList(),
  permissions: z.record(z.string(), FormSchema.permissionBinding()),
  members: z.array(
    z.object({
      user: objectId(),
      // The member roles, in the order the screen offers them.
      profile: z.enum([
        TABLE_PROFILE.OWNER,
        TABLE_PROFILE.ADMIN,
        TABLE_PROFILE.EDITOR,
        TABLE_PROFILE.CONTRIBUTOR,
        TABLE_PROFILE.VIEWER,
      ]),
    }),
  ),
  owner: objectId(),
  order: FormSchema.text().optional(),
  rowSlugFieldId: FormSchema.nullableText(),
  layoutFields: z.object({
    title: FormSchema.nullableText(),
    description: FormSchema.nullableText(),
    cover: FormSchema.nullableText(),
    category: FormSchema.nullableText(),
    startDate: FormSchema.nullableText(),
    endDate: FormSchema.nullableText(),
    color: FormSchema.nullableText(),
    participants: FormSchema.nullableText(),
    reminder: FormSchema.nullableText(),
  }),
})

export type TableUpdateFormValues = Infer<typeof TableDetailFormValidator>

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const TABLE_UPDATE_FORM_FIELDS = [
  'name',
  'slug',
  'description',
  'style',
  'logo',
  'permissions',
  'members',
  'owner',
  'order',
  'rowSlugFieldId',
  'layoutFields',
] as const

/**
 * Which layout roles each view style configures.
 *
 * **`title` is not here**, on purpose: it stopped being a layout
 * role and became a whole-table setting ("Campo usado para título do
 * registro"), always rendered, right below. Keeping it in both places
 * would show the same field twice on the same screen.
 */
type LayoutRole = {
  readonly role: keyof LayoutFields
  readonly label: string
  readonly type: string
}

const DESCRIPTION_ROLE: LayoutRole = {
  role: 'description',
  get label(): string {
    return m.common_description()
  },
  type: FIELD_TYPE.TEXT_LONG,
}

// Card, mosaic and gallery draw the same pair: description and cover.
const COVER_ROLES: ReadonlyArray<LayoutRole> = [
  DESCRIPTION_ROLE,
  {
    role: 'cover',
    get label(): string {
      return m.tables_layout_role_cover()
    },
    type: FIELD_TYPE.FILE,
  },
]

// Wide type on read (the style comes from the form as a string); `satisfies`
// pins the keys to the enum.
const LAYOUT_ROLE_CONFIG: Record<
  string,
  ReadonlyArray<LayoutRole> | undefined
> = {
  [TABLE_STYLE.CARD]: COVER_ROLES,
  [TABLE_STYLE.MOSAIC]: COVER_ROLES,
  [TABLE_STYLE.GALLERY]: COVER_ROLES,
  [TABLE_STYLE.DOCUMENT]: [
    DESCRIPTION_ROLE,
    {
      role: 'category',
      get label(): string {
        return m.fields_type_category()
      },
      type: FIELD_TYPE.CATEGORY,
    },
  ],
  // The `cover` role (FILE field) here is each item's file, not an image.
  [TABLE_STYLE.FILES]: [
    {
      role: 'category',
      get label(): string {
        return m.tables_files_folders()
      },
      type: FIELD_TYPE.CATEGORY,
    },
    {
      role: 'cover',
      get label(): string {
        return m.tables_files_file()
      },
      type: FIELD_TYPE.FILE,
    },
  ],
  [TABLE_STYLE.CALENDAR]: [
    DESCRIPTION_ROLE,
    {
      role: 'startDate',
      get label(): string {
        return m.tables_layout_role_start_date()
      },
      type: FIELD_TYPE.DATE,
    },
    {
      role: 'endDate',
      get label(): string {
        return m.tables_layout_role_end_date()
      },
      type: FIELD_TYPE.DATE,
    },
    {
      role: 'color',
      get label(): string {
        return m.tables_layout_role_color()
      },
      type: FIELD_TYPE.DROPDOWN,
    },
    {
      role: 'participants',
      get label(): string {
        return m.tables_layout_role_participants()
      },
      type: FIELD_TYPE.USER,
    },
    {
      role: 'reminder',
      get label(): string {
        return m.tables_layout_role_reminder()
      },
      type: FIELD_TYPE.FIELD_GROUP,
    },
  ],
} satisfies Partial<
  Record<ValueOf<typeof TABLE_STYLE>, ReadonlyArray<LayoutRole>>
>

export function TableFieldsDetail({
  form,
  isPending,
  mode,
  tableData,
}: {
  readonly form: UseFormReturn<TableUpdateFormValues>
  readonly isPending: boolean
  readonly mode: FormMode
  readonly tableData: WorkspaceTableShowResponse | null
}): React.JSX.Element {
  const isDisabled = mode === 'show' || isPending
  // Owner and guest role: only the owner or a privileged user changes them, and the
  // backend rejects (owner) or ignores (role) whatever comes from another editor.
  const { canAssignAccess } = useTablePermission(tableData ?? undefined)

  const currentStyle = useWatch({ control: form.control, name: 'style' })
  const permissions = useWatch({ control: form.control, name: 'permissions' })

  // Registered group: target of the presets that open to "signed-in user".
  const { data: groups } = useQuery(groupsAllQueryOptions())
  const match = (groups ?? []).find(
    (group) => group.slug?.toUpperCase() === 'REGISTERED',
  )
  const registeredGroupId = match?._id ?? null

  const collaborationPresetItems: Array<SelectItemData> = [
    ...COLLABORATION_PRESET_OPTIONS.map((preset) => ({
      value: preset,
      label: COLLABORATION_PRESET_LABEL[preset](),
    })),
    {
      value: COLLABORATION_PRESET.CUSTOM,
      label: COLLABORATION_PRESET_LABEL[COLLABORATION_PRESET.CUSTOM](),
    },
  ]

  function applyPreset(value: string): void {
    const preset = COLLABORATION_PRESET_OPTIONS.find((item) => item === value)
    if (!preset) return
    form.setValue(
      'permissions',
      applyCollaborationPreset(preset, registeredGroupId),
    )
  }

  const fields =
    tableData?.fields?.filter(
      (f) => !f.trashed && !ORDER_EXCLUDED_FIELD_TYPES.has(f.type),
    ) ?? []
  const orderOptions: Array<{ label: string; value: string }> = [
    { label: m.tables_order_none(), value: 'none' },
  ]
  for (const f of fields) {
    orderOptions.push({
      label: m.tables_order_asc_option({ name: f.name }),
      value: `${f.slug}:asc`,
    })
    orderOptions.push({
      label: m.tables_order_desc_option({ name: f.name }),
      value: `${f.slug}:desc`,
    })
  }

  const activeFields =
    tableData?.fields?.filter((f: FieldRecord) => !f.trashed) ?? []

  const fieldOptionsByType = (
    type: string,
  ): Array<{ label: string; value: string }> =>
    activeFields
      .filter((f: FieldRecord) => f.type === type)
      .map((f: FieldRecord) => ({ label: f.name, value: f._id }))

  const layoutRoles = LAYOUT_ROLE_CONFIG[currentStyle] ?? []

  let initialLogo:
    Array<NonNullable<WorkspaceTableShowResponse['logo']>> | undefined
  if (tableData?.logo) initialLogo = [tableData.logo]
  const textShortOptions = fieldOptionsByType(FIELD_TYPE.TEXT_SHORT)

  return (
    <FieldGroup
      data-testid="table-update-form-fields"
      className="gap-4 p-3 sm:p-2"
    >
      {mode !== 'show' && (
        <AppField
          name="logoFile"
          control={form.control}
        >
          <FieldFileUpload
            label={m.tables_detail_fields_logo()}
            accept="image/*"
            maxFiles={1}
            maxSize={4 * 1024 * 1024}
            placeholder={m.tables_detail_fields_drag_drop_logo_image()}
            shouldDeleteFromStorage
            // An empty list (logo removed) clears `logo`: before, only the upload
            // changed it and removing had no effect on save.
            onStorageChange={(storages) => {
              form.setValue('logo', storages[0]?._id ?? null)
            }}
            initialStorages={initialLogo}
          />
        </AppField>
      )}
      {mode === 'show' && (
        <FieldFilePreview
          label={m.tables_detail_fields_logo()}
          url={tableData?.logo?.url}
          alt={tableData?.logo?.filename}
        />
      )}

      <AppField
        name="name"
        control={form.control}
      >
        <FieldText
          label={m.common_name()}
          placeholder={m.tables_detail_fields_type_table_name()}
          disabled={isDisabled}
          icon={<FileTextIcon />}
          required
        />
      </AppField>

      <AppField
        name="slug"
        control={form.control}
      >
        <FieldText
          label="URL"
          placeholder={m.tables_detail_fields_e_g_my_table()}
          description={m.tables_detail_fields_use_lowercase_letters_hyphens_e()}
          disabled={isDisabled}
        />
      </AppField>

      <AppField
        name="description"
        control={form.control}
      >
        <FieldTextarea
          label={m.common_description()}
          placeholder={m.tables_detail_fields_type_description_table()}
          disabled={isDisabled}
          rows={3}
        />
      </AppField>

      <AppField
        name="style"
        control={form.control}
      >
        <TableStyleSelectField
          label={m.tables_detail_fields_display_layout()}
          placeholder={m.tables_detail_fields_select_display_style()}
          disabled={isDisabled}
          allowedStyles={getAllowedTableStyles(tableData)}
        />
      </AppField>

      {layoutRoles.length > 0 && (
        <FieldSet className="gap-3 rounded-lg border p-3">
          <FieldLegend
            variant="label"
            className="float-left mb-0 w-full text-muted-foreground"
          >
            {m.tables_detail_fields_layout_fields()}
          </FieldLegend>
          {layoutRoles.map((item) => (
            <AppField
              key={item.role}
              name={`layoutFields.${item.role}`}
              control={form.control}
            >
              <TableLayoutFieldSelect
                label={item.label}
                disabled={isDisabled}
                options={fieldOptionsByType(item.type)}
              />
            </AppField>
          ))}
        </FieldSet>
      )}

      {/* Permissions per action (Group | Public | Nobody) */}
      <FieldSet className="gap-3 rounded-lg border p-3">
        <FieldLegend
          variant="label"
          className="float-left mb-0 w-full text-muted-foreground"
        >
          {m.tables_detail_fields_table_permissions()}
        </FieldLegend>
        <FieldDescription className="text-xs">
          {m.tables_detail_fields_granting_action_group_only_takes()}
        </FieldDescription>

        {/* Collaboration preset: fills the 10 bindings at once. */}
        <Field className="gap-1.5">
          <FieldLabel
            htmlFor="table-collaboration-preset"
            className="text-xs font-normal text-muted-foreground"
          >
            {m.tables_detail_fields_collaboration_model()}
          </FieldLabel>
          <Select
            items={collaborationPresetItems}
            value={detectCollaborationPreset(permissions, registeredGroupId)}
            onValueChange={applyPreset}
            disabled={isDisabled}
          >
            <SelectTrigger
              id="table-collaboration-preset"
              className="w-full"
            >
              <SelectValue placeholder={m.tables_detail_fields_custom()} />
            </SelectTrigger>
            <SelectContent>
              {(item: SelectItemData): React.ReactNode => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  disabled={item.value === COLLABORATION_PRESET.CUSTOM}
                >
                  {item.label}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>

        {/* Compact table (action | who), grouped by Table / Field /
            Record. The payload follows the flat `permissions[action]` map. */}
        <TablePermissionGroups
          renderAction={(action) => (
            <AppField
              key={action}
              name={`permissions.${action}`}
              control={form.control}
            >
              <PermissionBindingRow
                action={action}
                disabled={isDisabled}
              />
            </AppField>
          )}
        />
      </FieldSet>

      {/* Table owner (owner change) */}
      <AppField
        name="owner"
        control={form.control}
      >
        <FieldOwnerSelect
          label={m.tables_detail_fields_owner()}
          disabled={isDisabled || !canAssignAccess}
        />
      </AppField>

      {/* Guests (collaboration roles) */}
      <AppField
        name="members"
        control={form.control}
      >
        <FieldTableMembers
          label={m.tables_detail_fields_guests()}
          disabled={isDisabled}
          profileLocked={!canAssignAccess}
        />
      </AppField>

      <AppField
        name="order"
        control={form.control}
      >
        <TableOrderSelectField
          label={m.tables_detail_fields_default_sorting()}
          description={m.tables_detail_fields_sets_default_sorting_records_list()}
          placeholder={m.tables_detail_fields_select_sorting()}
          disabled={isDisabled}
          options={orderOptions}
        />
      </AppField>

      {/* Field used as the record title — applies to every table, in
          any display mode. Restricted to short text on purpose: the
          `resolveLayoutField` does not check the configured field type, and the
          calendar view **writes** to it when creating an event. */}
      <AppField
        name="layoutFields.title"
        control={form.control}
      >
        <TableLayoutFieldSelect
          label={m.tables_detail_fields_field_used_record_title()}
          description={m.tables_detail_fields_used_sharing_cards_when_sending()}
          placeholder={m.tables_detail_fields_automatic_first_text_field()}
          emptyLabel={m.tables_detail_fields_automatic_first_text_field()}
          disabled={isDisabled || textShortOptions.length === 0}
          options={textShortOptions}
        />
      </AppField>

      {/* Field to generate the record URL slug */}
      <AppField
        name="rowSlugFieldId"
        control={form.control}
      >
        <TableLayoutFieldSelect
          label={m.tables_detail_fields_field_record_url_slug()}
          placeholder={m.tables_detail_fields_none()}
          emptyLabel={m.tables_detail_fields_none()}
          disabled={isDisabled || textShortOptions.length === 0}
          options={textShortOptions}
        />
      </AppField>
    </FieldGroup>
  )
}

type PermissionBindingRowProps = {
  readonly action: string
  readonly disabled: boolean
}

/**
 * A permissions table row: label and description in the first column, the
 * selector in the second. The `data-testid` is the same as `FieldPermissionBinding`,
 * which this row replaces here.
 */
function PermissionBindingRow({
  action,
  disabled,
}: PermissionBindingRowProps): React.JSX.Element {
  const { field } = useFieldValidation<PermissionBinding>(
    'PermissionBindingRow',
  )
  const label = PERMISSION_LABEL_MAPPER[action]?.() ?? action
  const description = PERMISSION_DESCRIPTION_MAPPER[action]?.()

  return (
    <TableRow
      data-testid="field-permission-binding"
      className="hover:bg-transparent"
    >
      <TableCell className="whitespace-normal align-top">
        <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
        {description && (
          <FieldDescription className="mt-0.5 text-xs">
            {description}
          </FieldDescription>
        )}
      </TableCell>
      <TableCell className="w-1/2 min-w-44 align-top">
        <PermissionBindingSelect
          id={field.name}
          disabled={disabled}
          value={field.value}
          onValueChange={(value) => {
            field.onChange(value)
          }}
        />
      </TableCell>
    </TableRow>
  )
}
