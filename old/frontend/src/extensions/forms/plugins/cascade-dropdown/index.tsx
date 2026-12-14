import {
  GearIcon,
  GitBranchIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '#/components/ui/item'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useCascadeDropdownConfigSaveMutation } from '#/integrations/tanstack-query/mutations/extensions/forms'
import { cascadeDropdownConfigQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import type {
  CascadeDropdownConfig as CascadeConfig,
  CascadeDropdownFilter as CascadeFilter,
  CascadeDropdownFilterOperator as FilterOperator,
} from '#/integrations/tanstack-query/queries/extensions/forms'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { toSelectItems } from '#/lib/combobox-search'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { getSelectionFieldOptions } from '#/lib/table'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

type CascadeDropdownPluginProps = {
  table?: WorkspaceTableShowResponse
  tableSlug?: string
  targetField?: FieldRecord
  targetFieldId?: string
  targetFieldSlug?: string
  sourceTableSlug?: string
  relationshipFieldSlug?: string
  disabled?: boolean
}

const EMPTY_VALUE = '__empty__'

const FILTERABLE_TYPES = new Set<string>([
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.DATE,
])

function newFilter(): CascadeFilter {
  return {
    id: uuid(),
    fieldId: '',
    fieldSlug: '',
    fieldType: '',
    operator: 'equals',
    value: null,
    values: [],
    dateStart: null,
    dateEnd: null,
  }
}

type OperatorOption = { value: FilterOperator; label: string }

const TEXT_OPERATORS: Array<OperatorOption> = [
  {
    value: 'contains',
    get label(): string {
      return m.cascade_operator_contains()
    },
  },
  {
    value: 'equals',
    get label(): string {
      return m.cascade_operator_equals()
    },
  },
  {
    value: 'not_equals',
    get label(): string {
      return m.cascade_operator_not_equals()
    },
  },
  {
    value: 'is_empty',
    get label(): string {
      return m.cascade_operator_is_empty()
    },
  },
  {
    value: 'is_not_empty',
    get label(): string {
      return m.cascade_operator_is_not_empty()
    },
  },
]

const DATE_OPERATORS: Array<OperatorOption> = [
  {
    value: 'date_between',
    get label(): string {
      return m.cascade_operator_date_between()
    },
  },
  {
    value: 'is_empty',
    get label(): string {
      return m.cascade_operator_is_empty()
    },
  },
  {
    value: 'is_not_empty',
    get label(): string {
      return m.cascade_operator_is_not_empty()
    },
  },
]

const CHOICE_OPERATORS: Array<OperatorOption> = [
  {
    value: 'equals',
    get label(): string {
      return m.cascade_operator_equals()
    },
  },
  {
    value: 'not_equals',
    get label(): string {
      return m.cascade_operator_not_equals()
    },
  },
  {
    value: 'is_empty',
    get label(): string {
      return m.cascade_operator_is_empty()
    },
  },
  {
    value: 'is_not_empty',
    get label(): string {
      return m.cascade_operator_is_not_empty()
    },
  },
]

const OPERATORS_BY_FIELD_TYPE: Partial<Record<string, Array<OperatorOption>>> =
  {
    [FIELD_TYPE.TEXT_SHORT]: TEXT_OPERATORS,
    [FIELD_TYPE.TEXT_LONG]: TEXT_OPERATORS,
    [FIELD_TYPE.DATE]: DATE_OPERATORS,
  }

function getOperators(fieldType: string): Array<OperatorOption> {
  return OPERATORS_BY_FIELD_TYPE[fieldType] ?? CHOICE_OPERATORS
}

function getInitialConfig(params: {
  tableSlug: string
  targetField: FieldRecord
  sourceTable: WorkspaceTableShowResponse
  relationshipField?: FieldRecord
  parentField?: FieldRecord
  filterField?: FieldRecord
}): CascadeConfig {
  const {
    tableSlug,
    targetField,
    sourceTable,
    relationshipField,
    parentField,
    filterField,
  } = params

  return {
    targetTableSlug: tableSlug,
    targetFieldId: targetField._id,
    targetFieldSlug: targetField.slug,
    sourceTableId: sourceTable._id,
    sourceTableSlug: sourceTable.slug,
    parentFieldId: parentField?._id ?? '',
    parentFieldSlug: parentField?.slug ?? '',
    childFieldId: filterField?._id ?? relationshipField?._id ?? '',
    childFieldSlug: filterField?.slug ?? relationshipField?.slug ?? '',
    enabled: false,
    parentWidth: 30,
    childWidth: 70,
    filters: [],
  }
}

function normalizeConfig(config: CascadeConfig): CascadeConfig {
  return {
    ...config,
    parentWidth: config.parentWidth ?? 30,
    childWidth: config.childWidth ?? 70,
    // A config saved before the filters existed comes without the key.
    filters: config.filters ?? [],
  }
}

function normalizeWidth(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(100, Math.max(1, Math.round(value)))
}

function getRelationshipTableSlug(field?: FieldRecord): string {
  return field?.relationship?.table?.slug ?? ''
}

export default function CascadeDropdownPlugin({
  table,
  tableSlug = '',
  targetField,
  targetFieldId: targetFieldIdProp,
  sourceTableSlug = '',
  relationshipFieldSlug = '',
  disabled = false,
}: CascadeDropdownPluginProps): React.JSX.Element | null {
  // No default value read from another prop in destructuring: compiler 1.0 does not
  // compile it (BuildHIR, LogicalExpression).
  const targetFieldId = targetFieldIdProp ?? targetField?._id ?? ''
  const sourceTable = useQuery(tableQueryOptions(sourceTableSlug))
  const { closeRef, close } = useDismissableDialog()
  const initializedDraftKeyRef = React.useRef('')

  const configQuery = useQuery({
    ...cascadeDropdownConfigQueryOptions(tableSlug, targetFieldId),
    enabled:
      Boolean(tableSlug) &&
      Boolean(targetFieldId) &&
      Boolean(sourceTableSlug) &&
      Boolean(relationshipFieldSlug),
    retry: false,
    throwOnError: false,
  })

  const sourceFields = (sourceTable.data?.fields ?? []).filter(
    (field) =>
      !field.trashed && !field.native && field.type !== FIELD_TYPE.FIELD_GROUP,
  )

  const availableParentFields = (table?.fields ?? []).filter(
    (field) =>
      !field.trashed &&
      !field.native &&
      field._id !== targetFieldId &&
      field.type === FIELD_TYPE.RELATIONSHIP,
  )

  const availableCascadeFilterFields = sourceFields.filter(
    (field) => field.type === FIELD_TYPE.RELATIONSHIP,
  )

  const cascadeFilterFields = availableCascadeFilterFields.filter(
    (filterField) => {
      const filterTableSlug = getRelationshipTableSlug(filterField)
      return availableParentFields.some(
        (parentField) =>
          getRelationshipTableSlug(parentField) === filterTableSlug,
      )
    },
  )

  const [draft, setDraft] = React.useState<CascadeConfig | null>(null)

  function computeParentFields(): Array<FieldRecord> {
    if (cascadeFilterFields.length === 0) return []
    const selectedFilter = cascadeFilterFields.find(
      (field) => field._id === draft?.childFieldId,
    )
    let filterSource = cascadeFilterFields
    if (selectedFilter) filterSource = [selectedFilter]
    const validFilterTableSlugs = new Set(
      filterSource
        .map((field) => getRelationshipTableSlug(field))
        .filter(Boolean),
    )
    return availableParentFields.filter((parentField) =>
      validFilterTableSlugs.has(getRelationshipTableSlug(parentField)),
    )
  }
  const parentFields = computeParentFields()

  const filterFields = sourceFields.filter((field) =>
    FILTERABLE_TYPES.has(field.type),
  )

  const relationshipField = sourceFields.find(
    (field) => field.slug === relationshipFieldSlug,
  )

  React.useEffect(() => {
    if (!targetField || !sourceTable.data) return
    let configSignature = 'new'
    if (configQuery.data) {
      configSignature = [
        configQuery.data._id ?? '',
        configQuery.data.parentFieldId ?? '',
        configQuery.data.parentFieldSlug ?? '',
        configQuery.data.childFieldId ?? '',
        configQuery.data.childFieldSlug ?? '',
        String(configQuery.data.enabled),
      ].join('|')
    }
    const draftKey = [
      tableSlug,
      targetField._id,
      sourceTable.data._id,
      configSignature,
    ].join(':')
    if (initializedDraftKeyRef.current === draftKey) return
    initializedDraftKeyRef.current = draftKey

    let defaultFilterField: (typeof cascadeFilterFields)[number] | undefined
    if (cascadeFilterFields.length === 1) {
      defaultFilterField = cascadeFilterFields[0]
    }
    let filterForDefault = defaultFilterField
    let savedChildFieldId = ''
    if (configQuery.data) {
      savedChildFieldId = normalizeConfig(configQuery.data).childFieldId
    }
    if (savedChildFieldId) {
      filterForDefault = cascadeFilterFields.find(
        (field) => field._id === savedChildFieldId,
      )
    }
    let parentFieldsForDefault = parentFields
    if (filterForDefault) {
      const filter = filterForDefault
      parentFieldsForDefault = availableParentFields.filter(
        (field) =>
          getRelationshipTableSlug(field) === getRelationshipTableSlug(filter),
      )
    }
    let defaultParentField: (typeof parentFieldsForDefault)[number] | undefined
    if (parentFieldsForDefault.length === 1) {
      defaultParentField = parentFieldsForDefault[0]
    }
    let normalized: CascadeConfig | null = null
    if (configQuery.data) normalized = normalizeConfig(configQuery.data)
    const next =
      normalized ??
      getInitialConfig({
        tableSlug,
        targetField,
        sourceTable: sourceTable.data,
        relationshipField,
        parentField: defaultParentField,
        filterField: defaultFilterField,
      })
    setDraft(next)
  }, [
    availableParentFields,
    cascadeFilterFields,
    configQuery.data,
    parentFields,
    relationshipField,
    sourceTable.data,
    tableSlug,
    targetField,
  ])

  const saveConfig = useCascadeDropdownConfigSaveMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      const next = normalizeConfig(data)
      setDraft(next)
      close()
      await invalidateResources(client, [['cascadeDropdown']])
      toast.success(m.cascade_dropdown_setting_saved(), {
        description:
          m.cascade_dropdown_cascading_dropdown_configured_successfully(),
      })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_cascade_dropdown_error_saving_settings(),
      })
    },
  })

  if (
    !targetField ||
    !sourceTableSlug ||
    targetField.type !== FIELD_TYPE.RELATIONSHIP
  ) {
    return null
  }

  if (sourceTable.status === 'pending' || configQuery.status === 'pending') {
    return (
      <Alert>
        <Spinner />
        <AlertDescription>
          {m.cascade_dropdown_loading_cascading_dropdown_settings()}
        </AlertDescription>
      </Alert>
    )
  }

  if (!sourceTable.data || !draft) {
    return null
  }

  if (cascadeFilterFields.length === 0 || parentFields.length === 0) {
    return null
  }

  const setParentField = (fieldSlug: string): void => {
    const field = parentFields.find((item) => item.slug === fieldSlug)
    const [onlyFilterField] = cascadeFilterFields
    setDraft((current) => {
      if (!current || !field) return current
      return {
        ...current,
        parentFieldId: field._id,
        parentFieldSlug: field.slug,
        ...(cascadeFilterFields.length === 1 &&
          onlyFilterField && {
            childFieldId: onlyFilterField._id,
            childFieldSlug: onlyFilterField.slug,
          }),
      }
    })
  }

  const setFilterField = (fieldSlug: string): void => {
    const field = cascadeFilterFields.find((item) => item.slug === fieldSlug)
    setDraft((current) => {
      if (!current || !field) return current
      const filterTableSlug = getRelationshipTableSlug(field)
      const currentParent = parentFields.find(
        (item) => item._id === current.parentFieldId,
      )
      const keepParent =
        currentParent &&
        getRelationshipTableSlug(currentParent) === filterTableSlug
      let parentFieldId = ''
      let parentFieldSlug = ''
      if (keepParent) {
        parentFieldId = current.parentFieldId
        parentFieldSlug = current.parentFieldSlug
      }
      return {
        ...current,
        childFieldId: field._id,
        childFieldSlug: field.slug,
        parentFieldId,
        parentFieldSlug,
      }
    })
  }

  const setFilters = (
    change: (filters: Array<CascadeFilter>) => Array<CascadeFilter>,
  ): void => {
    setDraft((current) => {
      if (!current) return current
      return { ...current, filters: change(current.filters ?? []) }
    })
  }

  const updateFilter = (
    filterId: string,
    updater: (filter: CascadeFilter) => CascadeFilter,
  ): void => {
    setFilters((filters) =>
      filters.map((filter) => {
        if (filter.id === filterId) return updater(filter)
        return filter
      }),
    )
  }

  const selectedParentField = availableParentFields.find(
    (field) => field._id === draft.parentFieldId,
  )
  let compatibleFilterFieldsForParent = cascadeFilterFields
  if (selectedParentField) {
    const parent = selectedParentField
    compatibleFilterFieldsForParent = cascadeFilterFields.filter(
      (field) =>
        getRelationshipTableSlug(field) === getRelationshipTableSlug(parent),
    )
  }
  const selectedFilterField = compatibleFilterFieldsForParent.find(
    (field) => field._id === draft.childFieldId,
  )
  let firstCompatibleFilterField:
    (typeof compatibleFilterFieldsForParent)[number] | undefined
  if (compatibleFilterFieldsForParent.length === 1) {
    firstCompatibleFilterField = compatibleFilterFieldsForParent[0]
  }
  const effectiveFilterField = selectedFilterField ?? firstCompatibleFilterField
  const effectiveSourceTableId =
    draft.sourceTableId || sourceTable.data?._id || ''
  const effectiveSourceTableSlug =
    draft.sourceTableSlug || sourceTable.data?.slug || sourceTableSlug
  const effectiveParentFieldId = selectedParentField?._id || ''
  const effectiveParentFieldSlug = selectedParentField?.slug || ''
  const effectiveChildFieldId = effectiveFilterField?._id || ''
  const effectiveChildFieldSlug = effectiveFilterField?.slug || ''

  const canSave =
    !disabled &&
    Boolean(effectiveSourceTableId) &&
    Boolean(effectiveSourceTableSlug) &&
    Boolean(effectiveParentFieldId) &&
    Boolean(effectiveParentFieldSlug) &&
    Boolean(effectiveChildFieldId) &&
    Boolean(effectiveChildFieldSlug) &&
    saveConfig.status !== 'pending'

  const handleSave = (enabledArg?: boolean): void => {
    const enabled = enabledArg ?? Boolean(draft.enabled)
    if (!canSave) {
      toast.error(m.cascade_dropdown_incomplete_setup(), {
        description: m.cascade_dropdown_select_field_should_update_field(),
      })
      return
    }

    saveConfig.mutate({
      tableSlug,
      fieldId: targetFieldId,
      body: {
        sourceTableId: effectiveSourceTableId,
        sourceTableSlug: effectiveSourceTableSlug,
        parentFieldId: effectiveParentFieldId,
        parentFieldSlug: effectiveParentFieldSlug,
        childFieldId: effectiveChildFieldId,
        childFieldSlug: effectiveChildFieldSlug,
        enabled,
        parentWidth: normalizeWidth(draft.parentWidth),
        childWidth: normalizeWidth(draft.childWidth),
        filters: draft.filters ?? [],
      },
    })
  }

  const parentSummary =
    selectedParentField?.name ??
    m.cascade_select_parent_field({ name: targetField.name })
  const showFilterFieldSelect = compatibleFilterFieldsForParent.length !== 1
  let filterFieldsGridClass = 'grid gap-3'
  if (showFilterFieldSelect) filterFieldsGridClass = 'grid gap-3 md:grid-cols-2'
  const isSaved = Boolean(draft._id || configQuery.data)
  let savedStatus: string = m.cascade_config_not_saved()
  if (isSaved) savedStatus = m.cascade_config_saved()

  const filtersContent = (draft.filters ?? []).map((filter) => {
    const selectedField = filterFields.find(
      (field) => field._id === filter.fieldId,
    )
    const operators = getOperators(filter.fieldType)
    const showValue =
      filter.operator !== 'is_empty' &&
      filter.operator !== 'is_not_empty' &&
      filter.operator !== 'date_between'
    const fieldOptions = getSelectionFieldOptions(selectedField)

    return (
      <div
        key={filter.id}
        className="grid gap-3 rounded-md border p-3 md:grid-cols-[1fr_150px_1fr_auto]"
      >
        <Select
          items={toSelectItems(
            filterFields,
            (field) => field._id,
            (field) => field.name,
            [{ value: EMPTY_VALUE, label: m.cascade_dropdown_field() }],
          )}
          value={filter.fieldId || EMPTY_VALUE}
          disabled={disabled}
          onValueChange={(value) => {
            const field = filterFields.find((item) => item._id === value)
            if (!field) return
            updateFilter(filter.id, (current) => ({
              ...current,
              fieldId: field._id,
              fieldSlug: field.slug,
              fieldType: field.type,
              operator: getOperators(field.type)[0]?.value ?? 'equals',
              value: null,
              values: [],
              dateStart: null,
              dateEnd: null,
            }))
          }}
        >
          <SelectTrigger aria-label={m.cascade_dropdown_filter_field()}>
            <SelectValue placeholder={m.cascade_dropdown_field()} />
          </SelectTrigger>
          <SelectContent />
        </Select>

        <Select
          items={operators}
          value={filter.operator}
          disabled={disabled || !filter.fieldId}
          onValueChange={(value) => {
            const match = operators.find((operator) => operator.value === value)
            if (!match) return
            updateFilter(filter.id, (current) => ({
              ...current,
              operator: match.value,
              value: null,
              values: [],
              dateStart: null,
              dateEnd: null,
            }))
          }}
        >
          <SelectTrigger aria-label={m.cascade_dropdown_filter_operator()}>
            <SelectValue placeholder={m.cascade_dropdown_operator()} />
          </SelectTrigger>
          <SelectContent />
        </Select>

        {showValue &&
          selectedField &&
          (selectedField.type === FIELD_TYPE.DROPDOWN ||
            selectedField.type === FIELD_TYPE.CATEGORY) && (
            <Select
              items={toSelectItems(
                fieldOptions,
                (option) => option.id,
                (option) => option.label,
                [{ value: EMPTY_VALUE, label: m.cascade_placeholder_value() }],
              )}
              value={filter.values[0] || EMPTY_VALUE}
              disabled={disabled}
              onValueChange={(value) => {
                updateFilter(filter.id, (current) => {
                  let nextValue: string | null = value
                  if (value === EMPTY_VALUE) nextValue = null
                  let nextValues: Array<string> = [value]
                  if (value === EMPTY_VALUE) nextValues = []
                  return { ...current, value: nextValue, values: nextValues }
                })
              }}
            >
              <SelectTrigger aria-label={m.cascade_dropdown_filter_value()}>
                <SelectValue placeholder={m.cascade_dropdown_value()} />
              </SelectTrigger>
              <SelectContent />
            </Select>
          )}

        {showValue &&
          selectedField &&
          selectedField.type !== FIELD_TYPE.DROPDOWN &&
          selectedField.type !== FIELD_TYPE.CATEGORY && (
            <Input
              value={filter.value ?? ''}
              disabled={disabled}
              placeholder={m.cascade_dropdown_value()}
              aria-label={m.cascade_dropdown_filter_value()}
              onChange={(event) => {
                updateFilter(filter.id, (current) => ({
                  ...current,
                  value: event.target.value,
                  values: [],
                }))
              }}
            />
          )}

        {filter.operator === 'date_between' && (
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="date"
              aria-label={m.cascade_dropdown_filter_start_date()}
              value={filter.dateStart ?? ''}
              disabled={disabled}
              onChange={(event) => {
                updateFilter(filter.id, (current) => ({
                  ...current,
                  dateStart: event.target.value || null,
                }))
              }}
            />
            <Input
              type="date"
              aria-label={m.cascade_dropdown_filter_end_date()}
              value={filter.dateEnd ?? ''}
              disabled={disabled}
              onChange={(event) => {
                updateFilter(filter.id, (current) => ({
                  ...current,
                  dateEnd: event.target.value || null,
                }))
              }}
            />
          </div>
        )}

        {!showValue && <div />}

        <Button
          aria-label={m.cascade_dropdown_remove_filter()}
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          onClick={() =>
            setFilters((filters) =>
              filters.filter((item) => item.id !== filter.id),
            )
          }
        >
          <TrashIcon />
        </Button>
      </div>
    )
  })

  return (
    <Item
      render={<section />}
      variant="outline"
      className="flex-wrap gap-3 bg-background p-4"
    >
      <ItemContent className="min-w-0">
        <ItemTitle>
          <GitBranchIcon className="size-4" />
          {m.cascade_dropdown_cascading_dropdown()}
        </ItemTitle>
        <ItemDescription>
          {draft.parentFieldId &&
            m.cascade_dropdown_updated_when_changes({
              name: targetField.name,
              parentSummary,
            })}
          {!draft.parentFieldId && parentSummary}
        </ItemDescription>
        <p className="text-xs text-muted-foreground">{savedStatus}</p>
      </ItemContent>
      <ItemActions className="gap-3">
        <Field
          orientation="horizontal"
          className="w-auto gap-2"
          data-disabled={disabled || saveConfig.status === 'pending'}
        >
          <FieldLabel
            htmlFor={`cascade-enabled-${targetField._id}`}
            className="font-normal text-muted-foreground"
          >
            {m.cascade_dropdown_active()}
          </FieldLabel>
          <Switch
            id={`cascade-enabled-${targetField._id}`}
            checked={Boolean(draft.enabled)}
            // Locked while saving: onSuccess waits for the refetch, a
            // click in between did not save (canSave false) and the draft
            // reloaded from GET undid the change without warning (PLG-03).
            disabled={disabled || saveConfig.status === 'pending'}
            onCheckedChange={(checked) => {
              setDraft((current) => {
                if (!current) return current
                return { ...current, enabled: checked }
              })
              // With the config already saved, the switch is the action: turning it on or off
              // saves right away. Before it only changed the draft, outside the
              // Dialog that has "Salvar", and the change was silently lost.
              // A config not saved yet still waits for "Salvar".
              if (isSaved && canSave) handleSave(checked)
            }}
          />
        </Field>
        <Dialog>
          <DialogTrigger
            render={
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
              />
            }
          >
            <GearIcon data-icon="inline-start" />
            <span>{m.cascade_dropdown_configure()}</span>
          </DialogTrigger>
          <DialogContent className="sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>
                {m.cascade_dropdown_configure_updating({
                  name: targetField.name,
                })}
              </DialogTitle>
              <DialogDescription>
                {m.cascade_dropdown_choose_which_field_when_changed()}
              </DialogDescription>
            </DialogHeader>

            <div className="grid max-h-panel-lg auto-rows-min gap-4 overflow-y-auto pr-1">
              <FieldGroup className={filterFieldsGridClass}>
                <Field>
                  <FieldLabel htmlFor={`cascade-parent-${targetField._id}`}>
                    {m.cascade_dropdown_field_updates({
                      name: targetField.name,
                    })}
                  </FieldLabel>
                  <Select
                    items={toSelectItems(
                      parentFields,
                      (field) => field.slug,
                      (field) => field.name,
                      [
                        {
                          value: EMPTY_VALUE,
                          label: m.cascade_placeholder_select(),
                        },
                      ],
                    )}
                    value={draft.parentFieldSlug || EMPTY_VALUE}
                    disabled={disabled}
                    onValueChange={(value) => {
                      if (value !== EMPTY_VALUE) setParentField(value)
                    }}
                  >
                    <SelectTrigger id={`cascade-parent-${targetField._id}`}>
                      <SelectValue
                        placeholder={m.cascade_dropdown_select_field()}
                      />
                    </SelectTrigger>
                    <SelectContent />
                  </Select>
                </Field>

                {showFilterFieldSelect && (
                  <Field>
                    <FieldLabel htmlFor={`cascade-child-${targetField._id}`}>
                      {m.cascade_dropdown_matching_field({
                        name: sourceTable.data.name,
                      })}
                    </FieldLabel>
                    <Select
                      items={toSelectItems(
                        compatibleFilterFieldsForParent,
                        (field) => field.slug,
                        (field) => field.name,
                        [
                          {
                            value: EMPTY_VALUE,
                            label: m.cascade_placeholder_select(),
                          },
                        ],
                      )}
                      value={draft.childFieldSlug || EMPTY_VALUE}
                      disabled={disabled}
                      onValueChange={(value) => {
                        if (value !== EMPTY_VALUE) setFilterField(value)
                      }}
                    >
                      <SelectTrigger id={`cascade-child-${targetField._id}`}>
                        <SelectValue
                          placeholder={m.cascade_dropdown_select_matching_field()}
                        />
                      </SelectTrigger>
                      <SelectContent />
                    </Select>
                  </Field>
                )}
              </FieldGroup>

              <div className="grid gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {m.cascade_dropdown_data_source_filters()}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.cascade_dropdown_no_extra_filters_only_chosen()}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    onClick={() =>
                      setFilters((filters) => [...filters, newFilter()])
                    }
                  >
                    <PlusIcon data-icon="inline-start" />
                    <span>{m.cascade_dropdown_add_filter()}</span>
                  </Button>
                </div>

                {filtersContent}
              </div>
            </div>

            <DialogFooter>
              <DialogClose
                render={
                  <Button
                    ref={closeRef}
                    type="button"
                    variant="outline"
                  />
                }
              >
                {m.common_cancel()}
              </DialogClose>
              <Button
                type="button"
                disabled={!canSave}
                onClick={() => handleSave()}
              >
                {saveConfig.status === 'pending' && (
                  <Spinner data-icon="inline-start" />
                )}
                <span>{m.cascade_dropdown_save_settings()}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </ItemActions>
    </Item>
  )
}
