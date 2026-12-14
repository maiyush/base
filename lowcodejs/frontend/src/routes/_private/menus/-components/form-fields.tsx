import { FileTextIcon } from '@phosphor-icons/react'
import type { UseFormReturn } from 'react-hook-form'
import { useFormState, useWatch } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  FieldEditor,
  FieldPermissionBinding,
  FieldText,
  FieldUrl,
  TableComboboxField,
} from '#/components/common/dynamic-table'
import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import { menuParentId, menuTableId } from '#/lib/menu/menu-ref'
import { publicBinding } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import {
  PERMISSION_TARGET,
  blankToNull,
  isStorageAddress,
  menuCreateBody,
  requiredText,
  storageAddress,
  z,
} from '@lowcodejs/shared'
import type {
  AdministratorMenuCreatePayload,
  AdministratorMenuShowResponse,
  Infer,
  WorkspaceFileShowResponse,
} from '@lowcodejs/shared'

import { ExtensionModuleSelect } from './extension-module-select'
import { FieldMenuCombobox } from './field-menu-combobox'
import { FieldMenuPositionSelect } from './field-menu-position-select'
import { FieldMenuTypeSelect } from './field-menu-type-select'
import { MenuIconPreview } from './menu-view'
import { parseMenuPosition } from './position'
import { SeparatorInfo } from './separator-info'

const menuBody = menuCreateBody()

/**
 * The menu form; create and edit have exactly the same fields. The body is
 * `AdministratorMenuCreateValidator` (`menuCreateBody`), and the screen differs in
 * three points: it adds `position` (from which `menuFormToPayload` derives
 * `order` on submit) and `iconFile` (the file picker, which never travels in the
 * body), and does not declare `order`.
 *
 * `table`, `parent`, `extension` and `visibility` are held as the screen draws
 * them (blank text, the extension pair before it is picked); the four
 * conditional requirements (table for `TABLE`/`FORM`, HTML for `PAGE`, URL for
 * `EXTERNAL`, extension for `EXTENSION_MODULE`) report on the **field itself**,
 * which is what makes each error mark the input that caused it.
 */
export const MenuFormValidator = FormSchema.extensionRequired(
  FormSchema.validUrl(
    FormSchema.requiredForMenuType(
      FormSchema.requiredForMenuType(
        FormSchema.requiredForMenuType(
          z.object({
            name: menuBody.name,
            type: menuBody.type,
            table: FormSchema.text().optional(),
            parent: FormSchema.text().optional(),
            html: menuBody.html.unwrap().unwrap().optional(),
            url: menuBody.url.unwrap().unwrap().optional(),
            // Only an image from this installation's storage, as in the API.
            icon: blankToNull(storageAddress().nullable()),
            isInitial: z.boolean(),
            extension: z
              .object({
                pkg: FormSchema.text(),
                extensionId: FormSchema.text(),
              })
              .nullable(),
            visibility: z.object({
              kind: z.enum(PERMISSION_TARGET),
              group: FormSchema.text().nullable(),
            }),
            position: requiredText(),
            iconFile: FormSchema.fileList(),
          }),
          'table',
          MENU_ITEM_TYPE.TABLE,
          MENU_ITEM_TYPE.FORM,
        ),
        'html',
        MENU_ITEM_TYPE.PAGE,
      ),
      'url',
      MENU_ITEM_TYPE.EXTERNAL,
    ),
  ),
)

export type MenuFormType = Infer<typeof MenuFormValidator>

/** Back to the listing: the forms back button and the exit after deletion. */
export const MENUS_BACK = {
  to: '/menus',
  search: { page: 1, perPage: 50 },
} as const

export const menuFormDefaultValues: MenuFormType = {
  name: '',
  // Table, not Separator: whoever only filled the Name created a separator without
  // noticing. With Table, saving without picking the table warns on the field.
  type: MENU_ITEM_TYPE.TABLE,
  table: '',
  html: '',
  url: '',
  icon: null,
  parent: '',
  position: '0',
  isInitial: false,
  extension: null,
  iconFile: [],
  visibility: publicBinding(),
}

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const MENU_FORM_FIELDS = [
  'name',
  'type',
  'table',
  'html',
  'url',
  'icon',
  'parent',
  'position',
  'isInitial',
  'extension',
  'visibility',
] as const

// A separator points nowhere: the "Destino" section only shows on the
// types that have a destination field of their own.
const MENU_TYPES_WITH_DESTINATION: ReadonlyArray<MenuFormType['type']> = [
  MENU_ITEM_TYPE.TABLE,
  MENU_ITEM_TYPE.FORM,
  MENU_ITEM_TYPE.PAGE,
  MENU_ITEM_TYPE.EXTERNAL,
  MENU_ITEM_TYPE.EXTENSION_MODULE,
]

export function hasMenuDestination(type: MenuFormType['type']): boolean {
  return MENU_TYPES_WITH_DESTINATION.includes(type)
}

/**
 * The create and edit payload from the form, with `order` resolved
 * from the position. `null` (and the error on the field) when the position is not valid.
 */
export function menuFormToPayload(
  form: UseFormReturn<MenuFormType>,
  values: MenuFormType,
): AdministratorMenuCreatePayload | null {
  const order = parseMenuPosition(values.position, values.parent)
  if (order === null) {
    form.setError('position', {
      message: m.menus_form_fields_position_invalid(),
    })
    return null
  }

  return {
    name: values.name,
    type: values.type,
    parent: values.parent || null,
    table: values.table || null,
    html: values.html || null,
    url: values.url || null,
    icon: values.icon || null,
    order,
    isInitial: values.type !== MENU_ITEM_TYPE.SEPARATOR && values.isInitial,
    extension: values.extension ?? null,
    visibility: values.visibility,
  }
}

/**
 * The menu fields, the same on create and edit. Without `menuId` it is
 * creation: nothing to exclude from the parent/position selects and no child.
 */
export function MenuFields({
  form,
  isPending,
  originalType,
  hasChildren = false,
  menuId,
}: {
  readonly form: UseFormReturn<MenuFormType>
  readonly isPending: boolean
  readonly originalType?: MenuFormType['type']
  readonly hasChildren?: boolean
  readonly menuId?: string
}): React.JSX.Element {
  const menuType = useWatch({ control: form.control, name: 'type' })
  const parent = useWatch({ control: form.control, name: 'parent' })
  const iconUrl = useWatch({ control: form.control, name: 'icon' })
  const iconFile = useWatch({ control: form.control, name: 'iconFile' })
  const extension = useWatch({ control: form.control, name: 'extension' })
  // `useFormState`, not `form.formState.errors`: the render read went stale under
  // the React Compiler and the module error only showed one render late (MENU-01,
  // TASKS 20.43).
  const { errors } = useFormState({ control: form.control, name: 'extension' })

  const isDisabled = isPending
  const isSeparatorWithChildren =
    originalType === MENU_ITEM_TYPE.SEPARATOR && hasChildren
  const hasDestination = hasMenuDestination(menuType)
  let testId = 'menu-create-form-fields'
  if (menuId) testId = 'menu-update-form-fields'

  return (
    <section
      data-testid={testId}
      className="flex flex-col gap-6 p-3 sm:p-2"
    >
      <FieldSet className="gap-4">
        <FieldLegend>{m.menus_form_fields_identification()}</FieldLegend>
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                label={m.common_name()}
                placeholder={m.menus_form_fields_type_menu_name()}
                required
                disabled={isDisabled}
                icon={<FileTextIcon />}
              />
            </AppField>

            <AppField
              name="type"
              control={form.control}
            >
              <FieldMenuTypeSelect
                label={m.common_type()}
                placeholder={m.menus_form_fields_select_menu_type()}
                disabled={isDisabled || isSeparatorWithChildren}
                required
              />
            </AppField>
          </div>

          {/* The type hint sticks to it, not at the end of the form. */}
          {menuType === MENU_ITEM_TYPE.SEPARATOR && <SeparatorInfo />}
          {isSeparatorWithChildren && (
            <FieldDescription className="text-xs -mt-2">
              {m.menus_form_fields_separator_has_active_submenus_so()}
            </FieldDescription>
          )}

          <Field>
            <FieldTitle>{m.menus_form_fields_icon()}</FieldTitle>
            <FieldDescription>
              {m.menus_form_fields_optional_image_used_icon_sidebar()}
            </FieldDescription>
            <FileUploadWithStorage
              value={iconFile}
              onValueChange={(files) => form.setValue('iconFile', files)}
              onStorageChange={(storages: Array<WorkspaceFileShowResponse>) => {
                form.setValue('icon', storages[0]?.url ?? null)
              }}
              accept="image/*"
              maxFiles={1}
              maxSize={4 * 1024 * 1024}
              placeholder={m.menus_form_fields_drag_select_image()}
              shouldDeleteFromStorage={false}
            />
            {iconUrl && (
              <MenuIconPreview
                src={iconUrl}
                alt={m.menus_form_fields_icon_preview()}
                label={m.menus_form_fields_current_icon()}
                className="mt-2"
              />
            )}
          </Field>
        </FieldGroup>
      </FieldSet>

      <FieldSet className="gap-4">
        <FieldLegend>{m.menus_form_fields_position()}</FieldLegend>
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="parent"
              control={form.control}
            >
              <FieldMenuCombobox
                label={m.menus_form_fields_parent_menu()}
                placeholder={m.menus_form_fields_none_root()}
                disabled={isDisabled}
                excludeId={menuId}
              />
            </AppField>

            <AppField
              name="position"
              control={form.control}
            >
              <FieldMenuPositionSelect
                label={m.menus_form_fields_insert_after()}
                parentId={parent || undefined}
                disabled={isDisabled}
                excludeId={menuId}
                required
              />
            </AppField>
          </div>

          {menuType !== MENU_ITEM_TYPE.SEPARATOR && (
            <AppField
              name="isInitial"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.menus_form_fields_home_page()}
                description={m.menus_form_fields_load_menu_when_opening_system()}
                disabled={isDisabled}
              />
            </AppField>
          )}
        </FieldGroup>
      </FieldSet>

      {hasDestination && (
        <FieldSet className="gap-4">
          <FieldLegend>{m.menus_form_fields_destination()}</FieldLegend>
          <FieldGroup className="gap-4">
            {(menuType === MENU_ITEM_TYPE.TABLE ||
              menuType === MENU_ITEM_TYPE.FORM) && (
              <AppField
                name="table"
                control={form.control}
              >
                <TableComboboxField
                  label={m.menus_form_fields_table()}
                  placeholder={m.menus_form_fields_select_table()}
                  disabled={isDisabled}
                  required
                />
              </AppField>
            )}

            {menuType === MENU_ITEM_TYPE.PAGE && (
              <AppField
                name="html"
                control={form.control}
              >
                <FieldEditor label={m.menus_form_fields_page_content()} />
              </AppField>
            )}

            {menuType === MENU_ITEM_TYPE.EXTERNAL && (
              <AppField
                name="url"
                control={form.control}
              >
                <FieldUrl
                  label="URL"
                  placeholder="https://exemplo.com"
                  disabled={isDisabled}
                  required
                />
              </AppField>
            )}

            {menuType === MENU_ITEM_TYPE.EXTENSION_MODULE && (
              <ExtensionModuleSelect
                label={m.menus_form_fields_module()}
                value={extension ?? null}
                // The select is not a registered field: without `shouldValidate` the
                // "Selecione um módulo de extensão" error only showed on the next
                // submit (B-032).
                onValueChange={(value) =>
                  form.setValue('extension', value, {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
                disabled={isDisabled}
                required
                error={errors.extension?.message ?? null}
              />
            )}
          </FieldGroup>
        </FieldSet>
      )}

      <FieldSet className="gap-4">
        <FieldLegend>{m.menus_form_fields_access()}</FieldLegend>
        <FieldGroup className="gap-4">
          <AppField
            name="visibility"
            control={form.control}
          >
            <FieldPermissionBinding
              label={m.menus_form_fields_visibility()}
              subject="menu"
              disabled={isDisabled}
            />
          </AppField>
        </FieldGroup>
      </FieldSet>
    </section>
  )
}
/**
 * The form values from the menu. It is the same for opening the edit and
 * for the `reset` after saving: with no argument `reset` goes back to the
 * first render `defaultValues`, and reopening the edit showed what was there
 * before saving -- saving again undid the edit.
 */
export function menuToFormValues(
  menu: AdministratorMenuShowResponse,
): MenuFormType {
  // A child shows the position starting at 1; the root, the raw `order`.
  let position = String(menu.order ?? 0)
  if (menu.parent) position = String((menu.order ?? 0) + 1)

  // An icon from outside the storage, saved before the API started rejecting it, does not
  // go back in the PATCH: editing discards it instead of blocking saving.
  let icon: string | null = null
  if (menu.icon && isStorageAddress(menu.icon)) icon = menu.icon

  return {
    name: menu.name,
    type: menu.type,
    table: menuTableId(menu) ?? '',
    html: menu.html ?? '',
    url: menu.url ?? '',
    icon,
    parent: menuParentId(menu) ?? '',
    position,
    isInitial: menu.isInitial ?? false,
    extension: menu.extension ?? null,
    iconFile: new Array<File>(),
    visibility: menu.visibility ?? publicBinding(),
  }
}
