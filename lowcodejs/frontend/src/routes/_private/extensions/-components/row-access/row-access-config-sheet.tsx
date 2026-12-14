import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { TableMultiSelect } from '#/components/common/dynamic-table'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Separator } from '#/components/ui/separator'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useExtensionBulkConfigureTableSettingsMutation } from '#/integrations/tanstack-query/mutations/extension'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import type { DialogHandle } from '#/lib/dialog-handle'
import { keepOpenOnPressIn } from '#/lib/dialog-handle'
import { FIELD_SLUG_PATTERN } from '#/lib/field-slug'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { handleApiError } from '#/lib/handle-api-error'
import { screenMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorExtensionShowResponse,
  Merge,
} from '@lowcodejs/shared'
import { z } from '@lowcodejs/shared'

import { DateWindowModeSelector } from './date-window-mode-selector'
import { GroupMatrix } from './group-matrix'
import {
  DEFAULT_ROW_ACCESS_SETTINGS,
  isRowAccessSettings,
  normalizeSettings,
  slugError,
} from './types'
import type { RowAccessSettings } from './types'
import { VisibilityValuesEditor } from './visibility-values-editor'

/**
 * The rules of `backend/app/extensions/core/plugins/row-access/settings-schema.ts`
 * (the plugin has no `_shared.validator.ts`; the config is validated on the
 * configuration route by that schema). The client checks before sending the batch.
 */

const VISIBILITY_VALUE_REGEX = /^[A-Z][A-Z0-9_]*$/

const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

const visibilityValue = z.string().min(1).max(32).regex(VISIBILITY_VALUE_REGEX)

const fieldSlugRule = z.string().min(1).max(255).regex(FIELD_SLUG_PATTERN)

/** The default value must be among the values of the enabled visibility. */
const visibility = z
  .object({
    enabled: z.boolean(),
    fieldSlug: fieldSlugRule,
    values: z
      .array(visibilityValue)
      .min(2)
      .max(8)
      .refine((list) => new Set(list).size === list.length, {
        params: { rule: 'array.distinct' },
      }),
    groupMatrix: z.record(z.string(), z.array(z.string().max(255))),
    defaultValue: visibilityValue,
  })
  .superRefine((section, context) => {
    if (!section.enabled) return
    if (section.values.includes(section.defaultValue)) return

    context.addIssue({
      code: 'custom',
      input: section.defaultValue,
      path: ['defaultValue'],
      params: { rule: 'defaultValueInValues', value: section.defaultValue },
    })
  })

/** The groups field slug is only required with the section enabled. */
const fieldVisibility = z
  .object({
    enabled: z.boolean(),
    fieldSlug: z.string().max(255).optional(),
  })
  .superRefine((section, context) => {
    if (!section.enabled) return
    if (
      typeof section.fieldSlug === 'string' &&
      FIELD_SLUG_PATTERN.test(section.fieldSlug)
    ) {
      return
    }

    context.addIssue({
      code: 'custom',
      input: section.fieldSlug,
      path: ['fieldSlug'],
      params: { rule: 'slugWhenEnabled' },
    })
  })

const dateWindow = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('off') }),
  z.object({
    mode: z.literal('createdAt-sliding'),
    slidingDays: z.number().int().positive().max(3650),
  }),
  z.object({
    mode: z.literal('createdAt-fixed'),
    fixedFrom: z.string().max(64).regex(ISO_DATETIME_REGEX).nullable(),
    fixedTo: z.string().max(64).regex(ISO_DATETIME_REGEX).nullable(),
  }),
  z.object({
    mode: z.literal('field-range'),
    validFromSlug: fieldSlugRule,
    validUntilSlug: fieldSlugRule,
  }),
])

/**
 * No backend counterpart: the sheet shape, the target tables along with the config that
 * goes to all of them. `groupMatrix` arrives already normalized (`normalizeSettings`),
 * so the `values` coverage the server checks is not repeated here.
 */
export const RowAccessSheetValidator = z.object({
  tableIds: z.array(z.string().trim().max(255)).min(1),
  visibility,
  fieldVisibility,
  creatorBypass: z.object({ enabled: z.boolean() }),
  dateWindow: dateWindow,
})

type RowAccessConfigSheetProps = Merge<
  Merge<
    React.ComponentProps<typeof SheetTrigger>,
    {
      readonly extension: AdministratorExtensionShowResponse | null
      /** When set, preloads that table config on open ("edit" mode). */
      readonly initialTableId?: string
    }
  >,
  {
    /**
     * Who opens it, when there is no user click. See `createDialogHandle`
     * in `lib/dialog-handle`: a trigger mounted in the same commit does not have
     * `onClick` yet, and the caller `ref.click()` opens nothing.
     */
    readonly handle?: DialogHandle
  }
>

/**
 * The "Validação" toast names the config key that was rejected, as the
 * server would call it: it is what the operator looks for in the plugin README.
 */
const ROW_ACCESS_MESSAGES = screenMessages({
  'tableIds.array.minLength': m.row_access_validation_table_ids_min,
  'visibility.values.array.minLength': m.row_access_validation_values_min,
  'visibility.values.array.maxLength': () =>
    m.row_access_validation_values_max({ max: '{{ max }}' }),
  'visibility.defaultValue.defaultValueInValues':
    m.row_access_validation_default_in_values,
  'fieldVisibility.fieldSlug.slugWhenEnabled':
    m.row_access_validation_field_slug,
  'dateWindow.slidingDays.number': m.row_access_validation_sliding_days,
  'dateWindow.slidingDays.withoutDecimals':
    m.row_access_validation_sliding_days,
  'dateWindow.slidingDays.positive': m.row_access_validation_sliding_days,
  'dateWindow.slidingDays.max': m.row_access_validation_sliding_days,
})

const SECTION_TITLE_CLASS =
  'text-sm font-semibold uppercase tracking-wide text-muted-foreground'

const OUTSIDE_PORTAL_SELECTOR =
  '[data-base-ui-portal], [data-slot="combobox-content"], [data-slot="combobox-list"], [data-slot="combobox-item"], [role="listbox"], [role="menu"], [role="option"]'

type SectionToggleProps = {
  readonly id: string
  readonly title: string
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
  readonly disabled: boolean
}

/** The section title with the "Ativa" that turns the whole section on. */
function SectionToggle({
  id,
  title,
  checked,
  onCheckedChange,
  disabled,
}: SectionToggleProps): React.JSX.Element {
  return (
    <div className="flex items-center justify-between">
      <h3 className={SECTION_TITLE_CLASS}>{title}</h3>
      <Field
        orientation="horizontal"
        className="w-auto"
        data-disabled={disabled}
      >
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(c) => onCheckedChange(Boolean(c))}
          disabled={disabled}
        />
        <FieldLabel htmlFor={id}>
          {m.extensions_row_access_config_sheet_active()}
        </FieldLabel>
      </Field>
    </div>
  )
}

/**
 * The config the Sheet opens with. With `initialTableId` it is "edit": the config
 * of that table. Without it it is a new config, with the default.
 *
 * Before, without `initialTableId`, the Sheet opened with the config of the **first**
 * configured table and with **all** the configured tables selected: a
 * "Salvar" without touching anything overwrote each one's config with the
 * first one's.
 */
function deriveInitialSettings(
  extension: AdministratorExtensionShowResponse | null,
  initialTableId: string | undefined,
): RowAccessSettings {
  if (!initialTableId) return DEFAULT_ROW_ACCESS_SETTINGS
  const target = extension?.tableSettings?.[initialTableId]
  if (!isRowAccessSettings(target)) return DEFAULT_ROW_ACCESS_SETTINGS

  // Settings saved before `fieldVisibility` existed do not carry the key.
  return {
    ...target,
    fieldVisibility:
      target.fieldVisibility ?? DEFAULT_ROW_ACCESS_SETTINGS.fieldVisibility,
  }
}

function deriveInitialTableIds(
  initialTableId: string | undefined,
): Array<string> {
  if (initialTableId) return [initialTableId]
  return []
}

export function RowAccessConfigSheet({
  ref,
  handle,
  extension,
  initialTableId,
  ...rest
}: RowAccessConfigSheetProps): React.JSX.Element | null {
  const { closeRef, close } = useDismissableDialog()
  const [tableIds, setTableIds] = React.useState<Array<string>>(() =>
    deriveInitialTableIds(initialTableId),
  )
  const [settings, setSettings] = React.useState<RowAccessSettings>(() =>
    deriveInitialSettings(extension, initialTableId),
  )
  const [applyErrors, setApplyErrors] = React.useState<Array<string>>([])

  // All groups: they are the GroupMatrix columns.
  const groupsQuery = useQuery(groupsAllQueryOptions())
  const groups = groupsQuery.data ?? []

  // Resets only when the target changes (another extension, another table), not on
  // every new `extension` object: the old effect depended on identity,
  // and every list refetch (window focus, invalidation) erased the edit in
  // progress. State adjusted during render, not an effect, as the React docs ask.
  const sheetTarget = (extension?._id ?? '').concat(':', initialTableId ?? '')
  const [loadedTarget, setLoadedTarget] = React.useState(sheetTarget)
  if (loadedTarget !== sheetTarget) {
    setLoadedTarget(sheetTarget)
    setSettings(deriveInitialSettings(extension, initialTableId))
    setTableIds(deriveInitialTableIds(initialTableId))
    setApplyErrors([])
  }

  const mutation = useExtensionBulkConfigureTableSettingsMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      // The bulk reconfigures scope per table, so the table detail goes too.
      await invalidateResources(client, [['extensions'], ['tables']])
      setApplyErrors([])
      if (data.skipped === 0) {
        toast.success(m.extensions_row_access_config_sheet_setting_saved(), {
          description: m.extensions_row_access_config_sheet_applied_to_tables({
            applied: data.applied,
          }),
        })
        close()
        return
      }
      setApplyErrors(data.errors)
      toast.error(m.extensions_row_access_config_sheet_some_tables_failed(), {
        description: m.extensions_row_access_config_sheet_applied_skipped({
          applied: data.applied,
          skipped: data.skipped,
        }),
      })
    },
    onError(error) {
      handleApiError(error, {
        context:
          m.feedback_row_access_config_sheet_error_configuring_row_access(),
      })
    },
  })

  if (!extension) return null
  const ext = extension
  const isPending = mutation.status === 'pending'

  function setVisibility<TKey extends keyof RowAccessSettings['visibility']>(
    key: TKey,
    value: RowAccessSettings['visibility'][TKey],
  ): void {
    setSettings((prev) => ({
      ...prev,
      visibility: { ...prev.visibility, [key]: value },
    }))
  }

  function setFieldVisibility<
    TKey extends keyof RowAccessSettings['fieldVisibility'],
  >(key: TKey, value: RowAccessSettings['fieldVisibility'][TKey]): void {
    setSettings((prev) => ({
      ...prev,
      fieldVisibility: { ...prev.fieldVisibility, [key]: value },
    }))
  }

  let fieldVisibilityError: string | null = null
  if (settings.fieldVisibility.enabled) {
    fieldVisibilityError = slugError(settings.fieldVisibility.fieldSlug)
  }

  function handleSave(): void {
    const normalized = normalizeSettings(settings)
    const checked = RowAccessSheetValidator.safeParse(
      { tableIds, ...normalized },
      { error: ROW_ACCESS_MESSAGES.error },
    )
    if (!checked.success) {
      toast.error(m.extensions_row_access_config_sheet_validation(), {
        description: checked.error.issues[0]?.message,
      })
      return
    }
    mutation.mutate({ _id: ext._id, tableIds, settings: normalized })
  }

  return (
    <Sheet
      handle={handle}
      // Prevents the Sheet from capturing clicks meant for the child portals
      // (TableMultiSelect's Combobox, DropdownMenu, Select).
      onOpenChange={keepOpenOnPressIn(OUTSIDE_PORTAL_SELECTOR)}
    >
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <SheetTrigger
          {...rest}
          ref={ref}
        />
      )}
      <SheetContent className="sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>
            {m.extensions_row_access_config_sheet_configure_row_access_control()}
          </SheetTitle>
          <SheetDescription>
            {m.extensions_row_access_config_sheet_applies_same_setting_all_selected()}
          </SheetDescription>
        </SheetHeader>

        <div className="grid flex-1 auto-rows-min gap-6 px-4 py-4">
          <Field>
            <FieldLabel htmlFor="row-access-tables">
              {m.extensions_row_access_config_sheet_target_tables()}
            </FieldLabel>
            <TableMultiSelect
              id="row-access-tables"
              value={tableIds}
              onValueChange={(v) => setTableIds(v)}
              placeholder={m.extensions_row_access_config_sheet_select_tables()}
              disabled={isPending}
            />
            <FieldDescription>
              {m.extensions_row_access_config_sheet_tables_selected({
                count: tableIds.length,
              })}
            </FieldDescription>
          </Field>

          <Separator />

          <div className="flex flex-col gap-3">
            <SectionToggle
              id="row-access-visibility-enabled"
              title={m.extensions_row_access_config_sheet_visibility_group()}
              checked={settings.visibility.enabled}
              onCheckedChange={(c) => setVisibility('enabled', c)}
              disabled={isPending}
            />

            {settings.visibility.enabled && (
              <FieldGroup className="gap-3">
                <VisibilityValuesEditor
                  values={settings.visibility.values}
                  matrix={settings.visibility.groupMatrix}
                  onChange={(values, matrix) =>
                    setSettings((p) => {
                      // The editor never leaves fewer than 2 values, so
                      // `firstValue` always exists.
                      const [firstValue] = values
                      let defaultValue = p.visibility.defaultValue
                      if (
                        !values.includes(defaultValue) &&
                        firstValue !== undefined
                      ) {
                        defaultValue = firstValue
                      }
                      return {
                        ...p,
                        visibility: {
                          ...p.visibility,
                          values,
                          groupMatrix: matrix,
                          defaultValue,
                        },
                      }
                    })
                  }
                  disabled={isPending}
                />

                <Field>
                  <FieldTitle>
                    {m.extensions_row_access_config_sheet_access_matrix_value_group()}
                  </FieldTitle>
                  <GroupMatrix
                    values={settings.visibility.values}
                    matrix={settings.visibility.groupMatrix}
                    groups={groups}
                    onChange={(matrix) => setVisibility('groupMatrix', matrix)}
                    disabled={isPending}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="row-access-default-value">
                    {m.extensions_row_access_config_sheet_default_value_new_rows_backfill()}
                  </FieldLabel>
                  <Select
                    items={settings.visibility.values.map((v) => ({
                      value: v,
                      label: v,
                    }))}
                    value={settings.visibility.defaultValue}
                    onValueChange={(v) => setVisibility('defaultValue', v)}
                    disabled={isPending}
                  >
                    <SelectTrigger id="row-access-default-value">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent />
                  </Select>
                </Field>
              </FieldGroup>
            )}
          </div>

          <Separator />

          <div className="flex flex-col gap-3">
            <SectionToggle
              id="row-access-field-visibility-enabled"
              title={m.extensions_row_access_config_sheet_visibility_groups_field()}
              checked={settings.fieldVisibility.enabled}
              onCheckedChange={(c) => setFieldVisibility('enabled', c)}
              disabled={isPending}
            />

            {settings.fieldVisibility.enabled && (
              <Field data-invalid={Boolean(fieldVisibilityError)}>
                <FieldLabel htmlFor="field-visibility-slug">
                  {m.extensions_row_access_config_sheet_field_slug_user_groups_type()}
                </FieldLabel>
                <Input
                  id="field-visibility-slug"
                  type="text"
                  value={settings.fieldVisibility.fieldSlug}
                  {...invalidProps(
                    Boolean(fieldVisibilityError),
                    'field-visibility-slug',
                  )}
                  onChange={(e) =>
                    setFieldVisibility('fieldSlug', e.target.value)
                  }
                  disabled={isPending}
                  placeholder="grupos-acesso"
                />
                {fieldVisibilityError && (
                  <FieldError id={errorId('field-visibility-slug')}>
                    {fieldVisibilityError}
                  </FieldError>
                )}
                <FieldDescription>
                  {m.extensions_row_access_config_sheet_row_only_shows_up_if()}
                </FieldDescription>
              </Field>
            )}
          </div>

          <Separator />

          <div className="flex flex-col gap-2">
            <h3 className={SECTION_TITLE_CLASS}>
              {m.extensions_row_access_config_sheet_creator_bypass()}
            </h3>
            <Field
              orientation="horizontal"
              data-disabled={isPending}
            >
              <Checkbox
                id="row-access-creator-bypass"
                checked={settings.creatorBypass.enabled}
                onCheckedChange={(c) =>
                  setSettings((p) => ({
                    ...p,
                    creatorBypass: { enabled: Boolean(c) },
                  }))
                }
                disabled={isPending}
              />
              <FieldLabel htmlFor="row-access-creator-bypass">
                {m.extensions_row_access_config_sheet_creators_always_see_edit_delete()}
              </FieldLabel>
            </Field>
          </div>

          <Separator />

          <div className="flex flex-col gap-2">
            <h3 className={SECTION_TITLE_CLASS}>
              {m.extensions_row_access_config_sheet_time_window()}
            </h3>
            <DateWindowModeSelector
              value={settings.dateWindow}
              onChange={(v) =>
                setSettings((prev) => ({ ...prev, dateWindow: v }))
              }
              disabled={isPending}
            />
          </div>

          {applyErrors.length > 0 && (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-col gap-1">
                {applyErrors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <SheetFooter>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="outline"
              />
            }
          >
            {m.common_cancel()}
          </SheetClose>
          <Button
            type="button"
            onClick={handleSave}
            disabled={isPending || tableIds.length === 0}
            data-testid="row-access-save-btn"
          >
            {isPending && <Spinner data-icon="inline-start" />}
            {m.extensions_row_access_config_sheet_save()} {tableIds.length}{' '}
            {m.extensions_row_access_config_sheet_table_s()}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
