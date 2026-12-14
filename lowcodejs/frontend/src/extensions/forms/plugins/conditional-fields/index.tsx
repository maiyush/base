import { arrayMove } from '@dnd-kit/helpers'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FunnelIcon,
  InfoIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useConditionalFieldsConfigSaveMutation } from '#/integrations/tanstack-query/mutations/extensions/forms'
import { conditionalFieldsConfigQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import { toSelectItems } from '#/lib/combobox-search'
import type {
  ConditionalFieldRule,
  ConditionalFieldRuleConflict,
} from '#/lib/conditional-form-rules'
import { findConditionalRuleConflicts } from '#/lib/conditional-form-rules'
import { FIELD_TYPE, TABLE_PERMISSION } from '#/lib/entity'
import { getSelectionFieldOptions } from '#/lib/table'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

type Props = {
  table?: WorkspaceTableShowResponse
}

type TargetFieldGroup = {
  id: string
  label: string
  fields: Array<FieldRecord>
}

function getConditionFields(
  table: WorkspaceTableShowResponse,
): Array<FieldRecord> {
  return getConfigurableFields(table).filter(
    (field) =>
      field.type === FIELD_TYPE.DROPDOWN || field.type === FIELD_TYPE.CATEGORY,
  )
}

function getConfigurableFields(
  table: WorkspaceTableShowResponse,
): Array<FieldRecord> {
  const groupFields = (table.groups ?? []).flatMap((group) => group.fields)

  return [...table.fields, ...groupFields].filter(
    (field) => !field.trashed && !field.native,
  )
}

function getFieldDisplayName(
  table: WorkspaceTableShowResponse,
  field: FieldRecord,
): string {
  const group = (table.groups ?? []).find((item) =>
    item.fields.some((groupField) => groupField._id === field._id),
  )

  if (group) return `${group.name} / ${field.name}`
  return field.name
}

function getRuleTitle(rule: ConditionalFieldRule, index: number): string {
  return (
    rule.label?.trim() ||
    m.conditional_rule_default_title({ position: index + 1 })
  )
}

function getTargetFieldGroups(
  table: WorkspaceTableShowResponse,
): Array<TargetFieldGroup> {
  const tableFields = table.fields.filter(
    (field) => !field.trashed && !field.native,
  )
  const groups = (table.groups ?? [])
    .map((group) => ({
      id: group._id ?? group.slug,
      label: group.name,
      fields: group.fields.filter((field) => !field.trashed && !field.native),
    }))
    .filter((group) => group.fields.length > 0)

  return [
    {
      id: 'table-fields',
      label: m.conditional_table_fields(),
      fields: tableFields,
    },
    ...groups,
  ].filter((group) => group.fields.length > 0)
}

function removeRuleTarget(
  rule: ConditionalFieldRule,
  fieldId: string,
): ConditionalFieldRule {
  if (!fieldId) return rule

  return {
    ...rule,
    showFieldIds: rule.showFieldIds.filter((item) => item !== fieldId),
    hideFieldIds: rule.hideFieldIds.filter((item) => item !== fieldId),
  }
}

function normalizeRuleTargets(
  rule: ConditionalFieldRule,
): ConditionalFieldRule {
  return removeRuleTarget(rule, rule.sourceFieldId)
}

function normalizeRule(
  rule: ConditionalFieldRule,
  index: number,
): ConditionalFieldRule {
  return {
    ...normalizeRuleTargets(rule),
    label: getRuleTitle(rule, index),
  }
}

function createRule(
  table: WorkspaceTableShowResponse,
  index: number,
): ConditionalFieldRule {
  const sourceField = getConditionFields(table)[0]
  const sourceValue = getSelectionFieldOptions(sourceField)[0]?.id ?? ''

  return {
    id: uuid(),
    label: m.conditional_rule_default_title({ position: index + 1 }),
    sourceFieldId: sourceField?._id ?? '',
    sourceFieldSlug: sourceField?.slug ?? '',
    sourceValue,
    showFieldIds: [],
    hideFieldIds: [],
  }
}

function useSaveConditionalFieldsConfig(): ReturnType<
  typeof useConditionalFieldsConfigSaveMutation
> {
  return useConditionalFieldsConfigSaveMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['conditionalFields']])
      toast.success(m.conditional_fields_setting_saved(), {
        description:
          m.conditional_fields_conditional_field_rules_were_updated(),
      })
    },
    onError() {
      toast.error(m.conditional_fields_could_not_save(), {
        description: m.conditional_fields_review_configured_rules_try_again(),
      })
    },
  })
}

function updateRuleTarget(
  rule: ConditionalFieldRule,
  fieldId: string,
  action: 'show' | 'hide',
  checked: boolean,
): ConditionalFieldRule {
  const add = (items: Array<string>): Array<string> => {
    if (items.includes(fieldId)) return items
    return [...items, fieldId]
  }
  const remove = (items: Array<string>): Array<string> =>
    items.filter((item) => item !== fieldId)

  if (action === 'show') {
    let showFieldIds = remove(rule.showFieldIds)
    if (checked) showFieldIds = add(rule.showFieldIds)
    let hideFieldIds = rule.hideFieldIds
    if (checked) hideFieldIds = remove(rule.hideFieldIds)
    return { ...rule, showFieldIds, hideFieldIds }
  }

  let hideFieldIds = remove(rule.hideFieldIds)
  if (checked) hideFieldIds = add(rule.hideFieldIds)
  let showFieldIds = rule.showFieldIds
  if (checked) showFieldIds = remove(rule.showFieldIds)
  return { ...rule, hideFieldIds, showFieldIds }
}

function getRuleLabel(
  rules: Array<ConditionalFieldRule>,
  ruleId: string,
): string {
  const index = rules.findIndex((rule) => rule.id === ruleId)
  const rule = rules[index]
  if (index < 0 || !rule) return m.conditional_rule_unknown()

  return getRuleTitle(rule, index)
}

function getConflictMessage(
  conflict: ConditionalFieldRuleConflict,
  rules: Array<ConditionalFieldRule>,
  fields: Array<FieldRecord>,
): string {
  const fieldName =
    fields.find((field) => field._id === conflict.fieldId)?.name ??
    m.conditional_field_removed()
  const ruleLabel = getRuleLabel(rules, conflict.ruleIds[0])

  return m.conditional_conflict({ rule: ruleLabel, field: fieldName })
}

/** The two boxes of each affected field, in row order. */
const TARGET_ACTIONS = [
  {
    action: 'show',
    get label(): string {
      return m.conditional_action_show()
    },
  },
  {
    action: 'hide',
    get label(): string {
      return m.conditional_action_hide()
    },
  },
] as const

type RuleEditorProps = {
  rule: ConditionalFieldRule
  table: WorkspaceTableShowResponse
  index: number
  totalRules: number
  onChange: (rule: ConditionalFieldRule) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}

function RuleEditor({
  rule,
  table,
  index,
  totalRules,
  onChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: RuleEditorProps): React.JSX.Element {
  const conditionFields = getConditionFields(table)
  const sourceField = conditionFields.find(
    (field) => field._id === rule.sourceFieldId,
  )
  const sourceOptions = getSelectionFieldOptions(sourceField)
  const targetFieldGroups = getTargetFieldGroups(table)
    .map((group) => ({
      ...group,
      fields: group.fields.filter((field) => field._id !== rule.sourceFieldId),
    }))
    .filter((group) => group.fields.length > 0)
  const title = getRuleTitle(rule, index)
  const sourceFieldName = sourceField?.name ?? m.conditional_field_not_found()
  let sourceFieldDisplayName = sourceFieldName
  if (sourceField) {
    sourceFieldDisplayName = getFieldDisplayName(table, sourceField)
  }
  const sourceValueLabel =
    sourceOptions.find((option) => option.id === rule.sourceValue)?.label ??
    m.conditional_value_not_found()
  const affectedCount = new Set([...rule.showFieldIds, ...rule.hideFieldIds])
    .size

  return (
    <AccordionItem
      value={rule.id}
      className="rounded-md border"
    >
      <div className="flex items-center gap-2 p-3 [&>h3]:min-w-0 [&>h3]:flex-1">
        <AccordionTrigger
          className="min-w-0 items-center gap-2 py-0 font-normal hover:no-underline"
          data-testid={`conditional-rule-toggle-${index}`}
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {index + 1}. {title}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {sourceFieldDisplayName} = {sourceValueLabel} -{' '}
              {m.conditional_affected_fields({ count: affectedCount })}
            </span>
          </span>
        </AccordionTrigger>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={m.conditional_fields_move_rule_up()}
            disabled={index === 0}
            onClick={onMoveUp}
            data-testid={`conditional-rule-move-up-${index}`}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={m.conditional_fields_move_rule_down()}
            disabled={index === totalRules - 1}
            onClick={onMoveDown}
            data-testid={`conditional-rule-move-down-${index}`}
          >
            <ArrowDownIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={m.conditional_fields_remove_rule()}
            onClick={onRemove}
            data-testid={`conditional-rule-remove-${index}`}
          >
            <TrashIcon />
          </Button>
        </div>
      </div>

      <AccordionContent className="grid gap-3 border-t p-3">
        <FieldGroup className="gap-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`conditional-rule-${rule.id}-label`}>
              {m.conditional_fields_rule_name()}
            </FieldLabel>
            <Input
              id={`conditional-rule-${rule.id}-label`}
              value={
                rule.label ??
                m.conditional_rule_default_title({ position: index + 1 })
              }
              onChange={(event) =>
                onChange({ ...rule, label: event.target.value })
              }
              placeholder={m.conditional_fields_rule({ value: index + 1 })}
              data-testid={`conditional-rule-label-${index}`}
            />
          </Field>

          <Field className="gap-1.5">
            <FieldLabel htmlFor={`conditional-rule-${rule.id}-source`}>
              {m.conditional_fields_controlling_field()}
            </FieldLabel>
            <Select
              items={toSelectItems(
                conditionFields,
                (field) => field._id,
                (field) => getFieldDisplayName(table, field),
              )}
              value={rule.sourceFieldId}
              onValueChange={(fieldId) => {
                const field = conditionFields.find(
                  (item) => item._id === fieldId,
                )
                const firstValue = getSelectionFieldOptions(field)[0]?.id ?? ''
                onChange({
                  ...removeRuleTarget(rule, field?._id ?? ''),
                  sourceFieldId: field?._id ?? '',
                  sourceFieldSlug: field?.slug ?? '',
                  sourceValue: firstValue,
                })
              }}
            >
              <SelectTrigger
                id={`conditional-rule-${rule.id}-source`}
                className="w-full"
              >
                <SelectValue
                  placeholder={m.conditional_fields_select_field()}
                />
              </SelectTrigger>
              <SelectContent />
            </Select>
          </Field>

          <Field className="gap-1.5">
            <FieldLabel htmlFor={`conditional-rule-${rule.id}-value`}>
              {m.conditional_fields_when_value()}
            </FieldLabel>
            <Select
              items={toSelectItems(
                sourceOptions,
                (option) => option.id,
                (option) => option.label,
              )}
              value={rule.sourceValue}
              onValueChange={(sourceValue) =>
                onChange({ ...rule, sourceValue })
              }
            >
              <SelectTrigger
                id={`conditional-rule-${rule.id}-value`}
                className="w-full"
              >
                <SelectValue
                  placeholder={m.conditional_fields_select_value()}
                />
              </SelectTrigger>
              <SelectContent />
            </Select>
          </Field>

          <FieldSet className="gap-2">
            <FieldLegend
              variant="label"
              className="mb-2"
            >
              {m.conditional_fields_affected_fields()}
            </FieldLegend>
            <ScrollArea className="max-h-72 rounded-md border">
              {targetFieldGroups.map((group) => (
                <div key={group.id}>
                  <div className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                    {group.label}
                  </div>
                  {group.fields.map((field) => {
                    const showChecked = rule.showFieldIds.includes(field._id)
                    const hideChecked = rule.hideFieldIds.includes(field._id)

                    return (
                      <div
                        key={field._id}
                        className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b px-3 py-2 last:border-b-0"
                      >
                        <span className="min-w-0 truncate text-sm">
                          {field.name}
                        </span>
                        {TARGET_ACTIONS.map(({ action, label }) => {
                          const checkboxId = `conditional-rule-${rule.id}-${action}-${field._id}`
                          let checked = hideChecked
                          if (action === 'show') checked = showChecked
                          return (
                            <Field
                              key={action}
                              orientation="horizontal"
                              className="w-auto gap-2"
                            >
                              <Checkbox
                                id={checkboxId}
                                // The visible label repeats on every row; the accessible
                                // name carries the field so each box is unique.
                                aria-label={`${label} ${field.name}`}
                                checked={checked}
                                onCheckedChange={(next) =>
                                  onChange(
                                    updateRuleTarget(
                                      rule,
                                      field._id,
                                      action,
                                      !!next,
                                    ),
                                  )
                                }
                              />
                              <FieldLabel
                                htmlFor={checkboxId}
                                className="text-xs font-normal text-muted-foreground"
                              >
                                {label}
                              </FieldLabel>
                            </Field>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </ScrollArea>
          </FieldSet>
        </FieldGroup>
      </AccordionContent>
    </AccordionItem>
  )
}

export default function ConditionalFieldsPlugin({
  table,
}: Props): React.JSX.Element | null {
  const permission = useTablePermission(table)
  const [open, setOpen] = React.useState(false)
  let label: string = m.conditional_configure()
  if (table) label = m.conditional_configure_named({ name: table.name })

  if (
    !table ||
    permission.isLoading ||
    !permission.can(TABLE_PERMISSION.UPDATE_TABLE)
  ) {
    return null
  }

  // The sheet is controlled and opened by the item click, which also closes the
  // menu (_doc-lib/base-ui.md#react/components/dialog, "Open from a menu"). As the
  // trigger of an item that kept the menu open, the menu popup stayed over the sheet
  // and took its clicks (PLG-02). The host menu is `keepMounted`, so closing it does
  // not unmount this sheet.
  return (
    <React.Fragment>
      <DropdownMenuItem
        className="w-full"
        data-testid="plugin-conditional-fields-config"
        onClick={() => setOpen(true)}
      >
        <FunnelIcon data-icon="inline-start" />
        <span>{m.conditional_fields_configure_conditionals()}</span>
        <span className="sr-only">{label}</span>
      </DropdownMenuItem>

      <Sheet
        open={open}
        onOpenChange={setOpen}
      >
        <SheetContent className="sm:max-w-2xl">
          <ConditionalFieldsSheetBody table={table} />
        </SheetContent>
      </Sheet>
    </React.Fragment>
  )
}

// Body mounted only when the Sheet opens (the primitive mounts SheetContent on
// open): the config is fetched here, on demand, and the rules initialize
// from it. Saving does not close (only a toast); closing is through Cancel (SheetClose),
// Esc or outside click.
function ConditionalFieldsSheetBody({
  table,
}: {
  table: WorkspaceTableShowResponse
}): React.JSX.Element {
  const slug = table.slug
  const config = useQuery({
    ...conditionalFieldsConfigQueryOptions(slug),
    enabled: Boolean(slug),
  })
  const saveConfig = useSaveConditionalFieldsConfig()
  const [rules, setRules] = React.useState<Array<ConditionalFieldRule>>([])

  // The rules come from the server **once** per open. The old effect
  // reapplied them on every new `config.data`, and every refetch (window focus, the
  // invalidation from another tab) threw away the rules the person was
  // editing. After saving, the local state is already what was saved.
  // Adjusted in render, not in an effect (react.dev: you-might-not-need-an-effect).
  const [loaded, setLoaded] = React.useState(false)
  if (!loaded && config.data) {
    setLoaded(true)
    setRules(config.data.rules.map(normalizeRule))
  }

  const conditionFields = getConditionFields(table)
  const canAddRule = conditionFields.length > 0
  const conflicts = findConditionalRuleConflicts(rules)
  const targetFields = getConfigurableFields(table)
  const hasConflicts = conflicts.length > 0

  return (
    <React.Fragment>
      <SheetHeader>
        <SheetTitle>{m.conditional_fields_conditional_fields()}</SheetTitle>
        <SheetDescription>
          {m.conditional_fields_configure_rules_table_show_hide()}
        </SheetDescription>
      </SheetHeader>

      <ScrollArea className="min-h-0 flex-1">
        <div className="grid auto-rows-min gap-3 px-4">
          {conditionFields.length === 0 && (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                {m.conditional_fields_create_dropdown_category_field_use()}
              </AlertDescription>
            </Alert>
          )}

          {config.status === 'pending' && (
            <Alert>
              <Spinner />
              <AlertDescription>
                {m.conditional_fields_loading_configuration()}
              </AlertDescription>
            </Alert>
          )}

          {config.status === 'error' && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertTitle>
                {m.conditional_fields_could_not_load_settings_table()}
              </AlertTitle>
            </Alert>
          )}

          {/* Uncontrolled Accordion: each rule opens and closes on its own
            (`multiple`), and a removed rule goes away along with the item. */}
          {config.status === 'success' && rules.length > 0 && (
            <Accordion
              multiple
              className="gap-3"
            >
              {rules.map((rule, index) => (
                <RuleEditor
                  key={rule.id}
                  rule={rule}
                  table={table}
                  index={index}
                  totalRules={rules.length}
                  onChange={(nextRule) => {
                    setRules((current) =>
                      current.map((item) => {
                        if (item.id === nextRule.id) return nextRule
                        return item
                      }),
                    )
                  }}
                  onMoveUp={() => {
                    setRules((current) => {
                      if (index > 0) return arrayMove(current, index, index - 1)
                      return current
                    })
                  }}
                  onMoveDown={() => {
                    setRules((current) => {
                      if (index < current.length - 1) {
                        return arrayMove(current, index, index + 1)
                      }
                      return current
                    })
                  }}
                  onRemove={() => {
                    setRules((current) =>
                      current.filter((item) => item.id !== rule.id),
                    )
                  }}
                />
              ))}
            </Accordion>
          )}

          {config.status === 'success' && hasConflicts && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertTitle>
                {m.conditional_fields_there_conflicts_rules()}
              </AlertTitle>
              <AlertDescription>
                {conflicts.map((conflict) => (
                  <p key={`${conflict.ruleIds.join('-')}-${conflict.fieldId}`}>
                    {getConflictMessage(conflict, rules, targetFields)}
                  </p>
                ))}
              </AlertDescription>
            </Alert>
          )}

          {config.status === 'success' && rules.length === 0 && (
            <Empty className="border p-4">
              <EmptyHeader>
                <EmptyDescription>
                  {m.conditional_fields_no_rule_configured_table_use()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </ScrollArea>

      <SheetFooter className="border-t">
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={!canAddRule || config.status !== 'success'}
            onClick={() =>
              setRules((current) => [
                ...current,
                createRule(table, current.length),
              ])
            }
          >
            <PlusIcon data-icon="inline-start" />
            <span>{m.conditional_fields_add_rule()}</span>
          </Button>

          <div className="flex gap-2">
            <SheetClose
              render={
                <Button
                  type="button"
                  variant="outline"
                />
              }
            >
              {m.common_cancel()}
            </SheetClose>
            <Button
              type="button"
              disabled={
                saveConfig.isPending ||
                config.status !== 'success' ||
                hasConflicts
              }
              onClick={() => {
                if (hasConflicts) {
                  toast.error(m.conditional_fields_rule_conflict(), {
                    description:
                      m.conditional_fields_resolve_conflicts_before_saving(),
                  })
                  return
                }

                saveConfig.mutate({
                  tableSlug: slug,
                  rules: rules.map(normalizeRule),
                })
              }}
            >
              {saveConfig.isPending && <Spinner data-icon="inline-start" />}
              {m.common_save()}
            </Button>
          </div>
        </div>
      </SheetFooter>
    </React.Fragment>
  )
}
