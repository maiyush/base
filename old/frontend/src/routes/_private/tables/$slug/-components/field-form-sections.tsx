import { FileTextIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormContext, useWatch } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  FieldEditor,
  FieldGroupCombobox,
  FieldGroupMultiSelect,
  FieldPermissionBinding,
  FieldText,
  FieldTextarea,
  TableFieldCategoryDefaultValue,
  TableFieldCategoryTree,
  TableFieldDateDefaultValue,
  TableFieldDropdownDefaultValue,
  TableFieldDropdownOptions,
  TableFieldFormatSelect,
  TableFieldRelationshipCardinality,
  TableFieldRelationshipFieldSelect,
  TableFieldRelationshipOnDeleteSelect,
  TableFieldRelationshipOrderSelect,
  TableFieldRelationshipTableSelect,
  TableFieldValidationsField,
  TableFieldVisibleChipsLimit,
} from '#/components/common/dynamic-table'
import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import { SwitchCard } from '#/components/common/switch-card'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { CHIPS_LIMIT_FIELD_TYPES } from '#/lib/constant'
import { detached } from '#/lib/detached'
import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import { pickLabelField } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import type { FieldCreateFormValues } from './field-fields-create'
import { TableFieldRelationshipLabelComposer } from './table-field-relationship-label-composer'
import { TableFieldUserDefaultValue } from './table-field-user-default-value'

/**
 * The sections the create and edit field forms have in common. They read the
 * form from `FormProvider`: the edit one is the create one plus `trashed`, and the
 * react-hook-form `Control` is invariant, so it does not go through a prop. The
 * edit locks come in through `lockAll`/`lockNonOptions` (false on create).
 */

/** The field labels per context; empty inherits the displayed title. */
const FIELD_LABEL_CONTEXTS = [
  {
    key: 'list',
    get label(): string {
      return m.fields_label_context_list()
    },
  },
  {
    key: 'filter',
    get label(): string {
      return m.fields_label_context_filter()
    },
  },
  {
    key: 'form',
    get label(): string {
      return m.fields_label_context_form()
    },
  },
  {
    key: 'detail',
    get label(): string {
      return m.fields_label_context_detail()
    },
  },
] as const

/** Where the field visibility by group applies. */
const FIELD_PERMISSION_CONTEXTS = [
  {
    key: 'list',
    get label(): string {
      return m.fields_field_management_list()
    },
  },
  {
    key: 'form',
    get label(): string {
      return m.menus_type_form()
    },
  },
  {
    key: 'detail',
    get label(): string {
      return m.fields_permission_context_detail()
    },
  },
] as const

export function FieldLabelsAccordion({
  placeholder,
  disabled,
  defaultValue,
}: {
  readonly placeholder: string
  readonly disabled: boolean
  readonly defaultValue?: Array<string>
}): React.JSX.Element {
  const form = useFormContext<FieldCreateFormValues>()
  return (
    <Accordion
      defaultValue={defaultValue}
      className="rounded-lg border"
    >
      <AccordionItem
        value="labels"
        className="px-3"
      >
        <AccordionTrigger className="py-3 text-muted-foreground hover:no-underline">
          {m.fields_field_form_sections_labels_context()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="gap-3">
            {FIELD_LABEL_CONTEXTS.map((context) => (
              <AppField
                key={context.key}
                name={`label.${context.key}`}
                control={form.control}
              >
                <FieldText
                  label={context.label}
                  placeholder={placeholder}
                  disabled={disabled}
                />
              </AppField>
            ))}
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

/**
 * Title, slug, labels per context and hint: the identification block that
 * create and edit field show the same, changing only the locks and the slug.
 */
export function FieldIdentityInputs({
  disabled,
  slugDisabled,
  slugDescription = m.kit_field_form_sections_technical_identifier_used_queries_integrations(),
  onSlugChange,
  onNameChange,
}: {
  readonly disabled: boolean
  readonly slugDisabled: boolean
  readonly slugDescription?: string
  /** The typed slug, already normalized by the caller. */
  readonly onSlugChange: (value: string) => string
  /** The typed title; whoever creates the field derives the slug from it. */
  readonly onNameChange?: (value: string) => void
}): React.JSX.Element {
  const form = useFormContext<FieldCreateFormValues>()
  const fieldName = useWatch({ control: form.control, name: 'name' })

  return (
    <>
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <AppField
          name="name"
          control={form.control}
        >
          <FieldText
            label={m.fields_field_form_sections_display_title()}
            placeholder={m.fields_field_form_sections_title_shown_end_user()}
            disabled={disabled}
            required
            onChangeTransform={(value) => {
              onNameChange?.(value)
              return value
            }}
          />
        </AppField>

        <AppField
          name="slug"
          control={form.control}
        >
          <FieldText
            label={m.fields_field_form_sections_slug()}
            placeholder="nome-slug-campo"
            disabled={slugDisabled}
            icon={<FileTextIcon />}
            description={slugDescription}
            onChangeTransform={onSlugChange}
            required
          />
        </AppField>
      </FieldGroup>

      {/* Closed: the four labels are optional and inherit the title. */}
      <FieldLabelsAccordion
        placeholder={
          fieldName || m.fields_field_form_sections_same_display_title()
        }
        disabled={disabled}
      />

      <AppField
        name="tip"
        control={form.control}
      >
        <FieldTextarea
          label={m.fields_field_form_sections_field_hint()}
          placeholder={m.fields_field_form_sections_help_text_shown_form()}
          disabled={disabled}
          rows={2}
        />
      </AppField>
    </>
  )
}

/**
 * Required flag (outside reaction, evaluation and HTML) and, on the group child
 * field, the display on the general list listing.
 */
export function FieldRequiredSwitches({
  isGroupField,
  requiredDisabled,
  parentListDisabled,
}: {
  readonly isGroupField: boolean
  readonly requiredDisabled: boolean
  readonly parentListDisabled: boolean
}): React.JSX.Element {
  const form = useFormContext<FieldCreateFormValues>()
  const fieldType = useWatch({ control: form.control, name: 'type' })
  const showRequired =
    fieldType !== FIELD_TYPE.REACTION &&
    fieldType !== FIELD_TYPE.EVALUATION &&
    fieldType !== FIELD_TYPE.HTML_CONTENT

  return (
    <>
      {showRequired && (
        <AppField
          name="required"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_required()}
            description={m.fields_field_form_sections_field_required()}
            disabled={requiredDisabled}
          />
        </AppField>
      )}

      {isGroupField && (
        <AppField
          name="showInParentList"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_show_general_list_view()}
            description={m.fields_field_form_sections_make_field_available_manage_main()}
            disabled={parentListDisabled}
          />
        </AppField>
      )}
    </>
  )
}

export function FieldPermissionsFieldSet({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const form = useFormContext<FieldCreateFormValues>()
  return (
    <FieldSet className="gap-4">
      <FieldLegend>
        {m.fields_field_form_sections_visibility_group()}
      </FieldLegend>
      <FieldDescription>
        {m.fields_field_form_sections_who_sees_field_list_form()}
      </FieldDescription>
      {FIELD_PERMISSION_CONTEXTS.map((context) => (
        <AppField
          key={context.key}
          name={`permissions.${context.key}`}
          control={form.control}
        >
          <FieldPermissionBinding
            label={context.label}
            disabled={disabled}
          />
        </AppField>
      ))}
    </FieldSet>
  )
}

export function FieldTypeConfigFieldSet({
  isPending,
  disabled,
  lockAll,
  lockNonOptions,
  isEditing,
  tableSlug,
  currentTableName,
  beforeValidations,
  renderRelationshipExtra,
}: {
  readonly isPending: boolean
  readonly disabled: boolean
  readonly lockAll: boolean
  readonly lockNonOptions: boolean
  /** On edit the relationship table is fixed and Order comes before the mode. */
  readonly isEditing: boolean
  readonly tableSlug: string
  readonly currentTableName: string | undefined
  readonly beforeValidations?: React.ReactNode
  readonly renderRelationshipExtra?: (
    relationshipTableSlug: string | undefined,
    relationshipFieldSlug: string | undefined,
  ) => React.ReactNode
}): React.JSX.Element {
  const form = useFormContext<FieldCreateFormValues>()
  const queryClient = useQueryClient()
  const fieldType = useWatch({ control: form.control, name: 'type' })
  const relationshipTableSlug = useWatch({
    control: form.control,
    name: 'relationship.tableSlug',
  })
  const textLongFormat = useWatch({ control: form.control, name: 'format' })
  const dropdownOptions = useWatch({ control: form.control, name: 'dropdown' })
  const categoryOptions = useWatch({ control: form.control, name: 'category' })
  const relationshipFieldSlug = useWatch({
    control: form.control,
    name: 'relationship.fieldSlug',
  })
  const fieldMultiple = useWatch({ control: form.control, name: 'multiple' })
  const relationshipMirrorMultiple = useWatch({
    control: form.control,
    name: 'relationship.mirrorMultiple',
  })
  const relationshipFormMode = useWatch({
    control: form.control,
    name: 'relationship.formMode',
  })
  const relationshipCustomLabel = useWatch({
    control: form.control,
    name: 'relationship.customLabel',
  })
  const relationshipLabelParts = useWatch({
    control: form.control,
    name: 'relationship.labelParts',
  })
  const relationshipLabelSeparator = useWatch({
    control: form.control,
    name: 'relationship.labelSeparator',
  })
  const relationshipMax = useWatch({
    control: form.control,
    name: 'relationship.max',
  })

  const relatedTableQuery = useQuery(
    tableQueryOptions(relationshipTableSlug ?? ''),
  )
  const currentTable = currentTableName ?? m.fields_relationship_this_table()
  const relatedTable =
    relatedTableQuery.data?.name ?? m.fields_relationship_related_table()

  const isTextShort = fieldType === FIELD_TYPE.TEXT_SHORT
  const isTextLong = fieldType === FIELD_TYPE.TEXT_LONG
  const isDropdown = fieldType === FIELD_TYPE.DROPDOWN
  const isDate = fieldType === FIELD_TYPE.DATE
  const isRelationship = fieldType === FIELD_TYPE.RELATIONSHIP
  // The 'manage' mode (repeater through /links) only makes sense in N:N (both sides
  // multiple). 1:1/1:N are handled through the FK in the row payload.
  const isManyToMany = fieldMultiple && relationshipMirrorMultiple
  const isCategory = fieldType === FIELD_TYPE.CATEGORY
  const isFile = fieldType === FIELD_TYPE.FILE
  const isFieldGroup = fieldType === FIELD_TYPE.FIELD_GROUP
  const isUser = fieldType === FIELD_TYPE.USER
  const isUserGroup = fieldType === FIELD_TYPE.USER_GROUP
  const isHtmlContent = fieldType === FIELD_TYPE.HTML_CONTENT

  const showMultiple =
    isDropdown || isFile || isFieldGroup || isCategory || isUser || isUserGroup
  // The "+N" summary only exists on fields that render chips (dropdown,
  // relationship, user) and only when they accept multiple values.
  const showVisibleChipsLimit =
    CHIPS_LIMIT_FIELD_TYPES.includes(fieldType) && fieldMultiple

  const lockedDisabled = disabled || lockAll
  const optionsDisabled = disabled || lockNonOptions

  // Auto-derived label: when picking the target table, sets which of its fields
  // becomes the options label (no manual selector). Only fills if empty. Lives
  // in the pick event, not in an effect that watched the query: the pick is
  // what causes the fill, and the effect ran on every render just to check.
  const handleTableChange = async (slug: string): Promise<void> => {
    form.setValue('relationship.tableSlug', slug)
    form.setValue('relationship.fieldId', '')
    form.setValue('relationship.fieldSlug', '')

    let related: WorkspaceTableShowResponse
    try {
      // Same key as `relatedTable` above: the fetch is a single one.
      related = await queryClient.query({
        ...tableQueryOptions(slug),
        staleTime: 'static',
      })
    } catch {
      // Without the table, the label is left to the manual pick in the selector.
      return
    }
    // Switched table, or picked the label, while the fetch was in flight.
    if (form.getValues('relationship.tableSlug') !== slug) return
    if (form.getValues('relationship.fieldSlug')) return
    const picked = pickLabelField(related)
    form.setValue('relationship.fieldId', picked.id)
    form.setValue('relationship.fieldSlug', picked.slug)
  }

  const formModeSwitch = isRelationship &&
    relationshipTableSlug &&
    isManyToMany && (
      <SwitchCard
        id="relationship-form-mode"
        title={m.fields_field_form_sections_manage_records_internally()}
        description={m.fields_field_form_sections_internal_tables_side_b_cards()}
        checked={relationshipFormMode === 'manage'}
        disabled={lockedDisabled}
        onCheckedChange={(checked: boolean): void => {
          let mode: 'select' | 'manage' = 'select'
          if (checked) mode = 'manage'
          form.setValue('relationship.formMode', mode)
        }}
      />
    )

  return (
    <FieldSet className="gap-4">
      <FieldLegend>
        {m.fields_field_form_sections_type_configuration()}
      </FieldLegend>
      {isHtmlContent && (
        <AppField
          name="htmlContent"
          control={form.control}
        >
          <FieldEditor
            label={m.fields_field_form_sections_html_content()}
            defaultMode="rich"
          />
        </AppField>
      )}

      {isTextShort && (
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <AppField
            name="format"
            control={form.control}
          >
            <TableFieldFormatSelect
              label={m.fields_field_form_sections_format()}
              placeholder={m.fields_field_form_sections_select_format_field()}
              disabled={lockedDisabled}
              fieldType={FIELD_TYPE.TEXT_SHORT}
              required
            />
          </AppField>

          <AppField
            name="defaultValue"
            control={form.control}
          >
            <FieldText
              label={m.fields_field_form_sections_default_value()}
              placeholder={m.fields_field_form_sections_default_value_leave_blank_if()}
              disabled={lockedDisabled}
            />
          </AppField>
        </FieldGroup>
      )}

      {isTextLong && (
        <AppField
          name="format"
          control={form.control}
        >
          <TableFieldFormatSelect
            label={m.fields_field_form_sections_format()}
            placeholder={m.fields_field_form_sections_select_format_field()}
            disabled={lockedDisabled}
            fieldType={FIELD_TYPE.TEXT_LONG}
            required
          />
        </AppField>
      )}

      {isTextLong && textLongFormat === FIELD_FORMAT.RICH_TEXT && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <FieldEditor label={m.fields_field_form_sections_default_value()} />
        </AppField>
      )}

      {isTextLong && textLongFormat !== FIELD_FORMAT.RICH_TEXT && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <FieldTextarea
            label={m.fields_field_form_sections_default_value()}
            placeholder={m.fields_field_form_sections_default_value_if_left_blank()}
            disabled={lockedDisabled}
            rows={3}
          />
        </AppField>
      )}

      {isDropdown && (
        <AppField
          name="dropdown"
          control={form.control}
        >
          <TableFieldDropdownOptions
            label={m.fields_field_form_sections_options()}
            placeholder={m.fields_field_form_sections_type_add()}
            disabled={disabled}
            required
          />
        </AppField>
      )}

      {isDropdown && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <TableFieldDropdownDefaultValue
            label={m.fields_field_form_sections_default_value()}
            disabled={disabled}
            dropdown={dropdownOptions ?? []}
          />
        </AppField>
      )}

      {isDropdown && (
        <AppField
          name="allowCustomDropdownOptions"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_allow_user_add_new_tags()}
            description={m.fields_field_form_sections_lets_new_option_saved_when()}
            disabled={optionsDisabled}
          />
        </AppField>
      )}

      {isRelationship && (
        <AppField
          name="allowCreateRelationshipRecords"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_allow_adding_new_records()}
            description={m.fields_field_form_sections_shows_new_option_create_record()}
            disabled={optionsDisabled}
          />
        </AppField>
      )}

      {isDate && (
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <AppField
            name="format"
            control={form.control}
          >
            <TableFieldFormatSelect
              label={m.fields_field_form_sections_date_format()}
              placeholder={m.fields_field_form_sections_select_date_format()}
              disabled={lockedDisabled}
              fieldType={FIELD_TYPE.DATE}
              required
            />
          </AppField>

          <AppField
            name="defaultValue"
            control={form.control}
          >
            <TableFieldDateDefaultValue
              label={m.fields_field_form_sections_default_value()}
              disabled={lockedDisabled}
            />
          </AppField>
        </FieldGroup>
      )}

      {/* Relationship Table field: fixed after creation. Switching the
      table of an existing field left the saved links orphaned. */}
      {isRelationship && (
        <AppField
          name="relationship.tableId"
          control={form.control}
        >
          <TableFieldRelationshipTableSelect
            label={m.fields_field_form_sections_relationship_table()}
            placeholder={m.fields_field_form_sections_select_table()}
            disabled={disabled || isEditing}
            onTableChange={detached(handleTableChange)}
            required
          />
        </AppField>
      )}

      {isRelationship &&
        relationshipTableSlug &&
        relationshipTableSlug === tableSlug && (
          <Alert variant="info">
            <AlertDescription>
              {m.fields_field_form_sections_self_relationship_field_links_records()}
            </AlertDescription>
          </Alert>
        )}

      {/* Link mode on the form (relationship): N:N only */}
      {!isEditing && formModeSwitch}

      {isRelationship && (
        <AppField
          name="relationship.order"
          control={form.control}
        >
          <TableFieldRelationshipOrderSelect
            label={m.fields_field_form_sections_order()}
            placeholder={m.fields_field_form_sections_select_order()}
            disabled={lockedDisabled}
            required
          />
        </AppField>
      )}

      {isEditing && formModeSwitch}

      {/* Cardinality and link configuration (relationship) */}
      {isRelationship && relationshipTableSlug && (
        <>
          <AppField
            name="multiple"
            control={form.control}
          >
            <FieldBooleanSwitch
              label={m.fields_field_form_sections_record_have_several_2({
                currentTable,
                relatedTable,
              })}
              description={m.fields_field_form_sections_when_each_record_link_several_2(
                { currentTable, relatedTable },
              )}
              disabled={optionsDisabled}
            />
          </AppField>

          <AppField
            name="relationship.mirrorMultiple"
            control={form.control}
          >
            <FieldBooleanSwitch
              label={m.fields_field_form_sections_record_have_several({
                relatedTable,
                currentTable,
              })}
              description={m.fields_field_form_sections_when_each_record_link_several(
                { relatedTable, currentTable },
              )}
              disabled={lockedDisabled}
            />
          </AppField>

          {isManyToMany && relationshipFormMode === 'manage' && (
            <>
              <AppField
                name="relationship.sourceVisible"
                control={form.control}
              >
                <FieldBooleanSwitch
                  label={m.fields_field_form_sections_manage_relationship_table_2(
                    { currentTable },
                  )}
                  description={m.fields_field_form_sections_shows_links_table_when_opening_2(
                    { currentTable },
                  )}
                  disabled={lockedDisabled}
                />
              </AppField>

              <AppField
                name="relationship.mirrorVisible"
                control={form.control}
              >
                <FieldBooleanSwitch
                  label={m.fields_field_form_sections_manage_relationship_table(
                    { relatedTable },
                  )}
                  description={m.fields_field_form_sections_shows_links_table_when_opening(
                    { relatedTable },
                  )}
                  disabled={lockedDisabled}
                />
              </AppField>
            </>
          )}

          {fieldMultiple && (
            <Field>
              <FieldLabel htmlFor="relationship-max">
                {m.fields_field_form_sections_maximum_links_per_record()}
              </FieldLabel>
              <NumberField
                id="relationship-max"
                min={1}
                disabled={lockedDisabled}
                value={relationshipMax ?? null}
                onValueChange={(value): void => {
                  form.setValue('relationship.max', value)
                }}
              >
                <NumberFieldInput
                  placeholder={m.fields_field_form_sections_unlimited()}
                />
              </NumberField>
              <FieldDescription>
                {m.fields_field_form_sections_limit_links_per_record_side()}
              </FieldDescription>
            </Field>
          )}

          <AppField
            name="relationship.onDelete"
            control={form.control}
          >
            <TableFieldRelationshipOnDeleteSelect
              label={m.fields_field_form_sections_behavior_delete()}
              required
              disabled={lockedDisabled}
            />
          </AppField>

          <TableFieldRelationshipCardinality
            sourceMultiple={fieldMultiple}
            mirrorMultiple={relationshipMirrorMultiple}
          />

          {relationshipFormMode === 'select' && (
            <>
              <AppField
                name="relationship.fieldId"
                control={form.control}
              >
                <TableFieldRelationshipFieldSelect
                  label={m.fields_field_form_sections_label()}
                  placeholder={m.fields_field_form_sections_select_display_field()}
                  disabled={lockedDisabled}
                  tableSlug={relationshipTableSlug}
                  onFieldChange={(slug) => {
                    form.setValue('relationship.fieldSlug', slug)
                  }}
                />
              </AppField>

              <AppField
                name="relationship.customLabel"
                control={form.control}
              >
                <FieldBooleanSwitch
                  label={m.fields_field_form_sections_customize_how_options_displayed()}
                  description={m.fields_field_form_sections_default_option_shows_only_main()}
                  disabled={lockedDisabled}
                />
              </AppField>

              {relationshipCustomLabel && (
                <TableFieldRelationshipLabelComposer
                  rootTableSlug={relationshipTableSlug}
                  parts={relationshipLabelParts ?? []}
                  separator={relationshipLabelSeparator ?? ''}
                  disabled={lockedDisabled}
                  onChange={(parts, separator) => {
                    form.setValue('relationship.labelParts', parts)
                    form.setValue('relationship.labelSeparator', separator)
                  }}
                />
              )}
            </>
          )}
        </>
      )}

      {isRelationship &&
        renderRelationshipExtra?.(relationshipTableSlug, relationshipFieldSlug)}

      {isCategory && (
        <AppField
          name="category"
          control={form.control}
        >
          <TableFieldCategoryTree
            label={m.fields_field_form_sections_category_structure()}
            required
          />
        </AppField>
      )}

      {isCategory && (categoryOptions?.length ?? 0) > 0 && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <TableFieldCategoryDefaultValue
            label={m.fields_field_form_sections_default_value()}
            disabled={lockedDisabled}
            categories={categoryOptions ?? []}
          />
        </AppField>
      )}

      {isUser && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <TableFieldUserDefaultValue
            label={m.fields_field_form_sections_default_value()}
            disabled={lockedDisabled}
          />
        </AppField>
      )}

      {/* Default Value field (USER_GROUP): multiple groups when the field
      accepts multiple; submit normalizes both formats into an array. */}
      {isUserGroup && fieldMultiple && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <FieldGroupMultiSelect
            label={m.fields_field_form_sections_default_value()}
            placeholder={m.fields_field_form_sections_no_default_value()}
            disabled={lockedDisabled}
          />
        </AppField>
      )}

      {isUserGroup && !fieldMultiple && (
        <AppField
          name="defaultValue"
          control={form.control}
        >
          <FieldGroupCombobox
            label={m.fields_field_form_sections_default_value()}
            placeholder={m.fields_field_form_sections_no_default_value()}
            disabled={lockedDisabled}
          />
        </AppField>
      )}

      {/* USER field: save the signed-in user when empty */}
      {isUser && (
        <AppField
          name="fillWithCurrentUserWhenEmpty"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_use_signed_user_when_empty()}
            description={m.fields_field_form_sections_fill_signed_user_when_no()}
            disabled={lockedDisabled}
          />
        </AppField>
      )}

      {/* USER_GROUP field: save the signed-in user groups when empty */}
      {isUserGroup && (
        <AppField
          name="fillWithCurrentUserGroupsWhenEmpty"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_use_signed_users_groups_when()}
            description={m.fields_field_form_sections_fill_signed_users_groups_when()}
            disabled={lockedDisabled}
          />
        </AppField>
      )}

      {showMultiple && (
        <AppField
          name="multiple"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.fields_field_form_sections_allow_multiple()}
            description={m.fields_field_form_sections_should_field_allow_multiple_values()}
            disabled={optionsDisabled}
          />
        </AppField>
      )}

      {/* Number of chips shown before summarizing as "+N" */}
      {showVisibleChipsLimit && (
        <AppField
          name="visibleChipsLimit"
          control={form.control}
        >
          <TableFieldVisibleChipsLimit disabled={optionsDisabled} />
        </AppField>
      )}

      {beforeValidations}

      {(isTextShort || isTextLong || isUser || isUserGroup) && (
        <AppField
          name="validations"
          control={form.control}
        >
          <TableFieldValidationsField
            label={m.fields_field_form_sections_validations()}
            fieldType={fieldType}
            multiple={fieldMultiple}
            disabled={isPending}
          />
        </AppField>
      )}
    </FieldSet>
  )
}
