import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { useWatch } from 'react-hook-form'

import { RowLookupOptions } from '#/components/common/option-combobox'
import { Combobox, ComboboxContent } from '#/components/ui/combobox'
import { Field, FieldError } from '#/components/ui/field'
import { useCascadeOptionReadPaginatedInfinite } from '#/hooks/tanstack-query/use-cascade-option-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { usePagedCache } from '#/hooks/use-users-by-id'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import type { CascadeDropdownConfig } from '#/integrations/tanstack-query/queries/extensions/forms'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { mergeById } from '#/lib/by-id'
import { typedSearch } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { resolveRelationshipLabel } from '#/lib/relationship-label'
import type { SearchableOption } from '#/lib/row-form-value'
import { watchedValueIds } from '#/lib/row-form-value'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceRowShowResponse } from '@lowcodejs/shared'

import {
  ComboboxInputSpinner,
  RelationshipNotConfigured,
  SingleRowInput,
  useRelatedRowCreate,
} from './relationship-combobox-parts'
import { TableRowFieldLabel } from './table-row-field-label'
import type { TableRowRelationshipFieldProps } from './table-row-relationship-field'

export function CascadeRelationshipField({
  field,
  disabled,
  tableSlug,
  config,
}: Merge<
  TableRowRelationshipFieldProps,
  {
    readonly tableSlug: string
    readonly config: CascadeDropdownConfig
  }
>): React.JSX.Element {
  const queryClient = useQueryClient()
  const {
    field: formField,
    isInvalid,
    errors,
    control,
    errorId,
  } = useFieldValidation<Array<SearchableOption>>('CascadeRelationshipField')

  const relConfig = field.relationship
  const relatedTable = useQuery(tableQueryOptions(config.sourceTableSlug))
  const createRelated = useRelatedRowCreate(field, disabled, relatedTable.data)
  const [childSearchQuery, setChildSearchQuery] = React.useState('')
  const debouncedChildQuery = useDebouncedValue(childSearchQuery, 300)
  const previousParentValueRef = React.useRef<string | null>(null)

  const selectedChildId = (formField.value ?? [])[0]?.value ?? ''
  const selectedChildRow = useQuery(
    rowQueryOptions(config.sourceTableSlug, selectedChildId),
  )

  // The picked parent id: `useWatch` with a dynamic `name` returns `any`, and
  // the form boundary reads it (the option `value`, the document `_id`).
  const watchedParent: unknown = useWatch({
    control,
    name: config.parentFieldSlug,
  })
  const parentValue = watchedValueIds(watchedParent)[0] ?? ''

  React.useEffect(() => {
    if (previousParentValueRef.current === null) {
      previousParentValueRef.current = parentValue
      return
    }

    if (previousParentValueRef.current === parentValue) return

    previousParentValueRef.current = parentValue
    setChildSearchQuery('')
    formField.onChange([])
  }, [formField, parentValue])

  const childOptions = useCascadeOptionReadPaginatedInfinite(
    {
      sourceTableSlug: config.sourceTableSlug,
      targetTableSlug: tableSlug,
      fieldId: field._id,
      parentValue,
      search: debouncedChildQuery,
      perPage: 10,
    },
    { enabled: config.enabled && Boolean(parentValue) },
  )
  const {
    rows: childRows,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(childOptions.data?.pages)

  React.useEffect(() => {
    const row = selectedChildRow.data
    if (!row) return
    setSelectedCache((prev) => mergeById(prev, [row]))
  }, [selectedChildRow.data, setSelectedCache])

  function computeSelectedChild(): WorkspaceRowShowResponse | null {
    if (!selectedChildId) return null
    const cached = selectedCache.get(selectedChildId)
    if (cached) return cached
    return childRows.find((row) => row._id === selectedChildId) ?? null
  }
  const selectedChild = computeSelectedChild()

  function computeChildItems(): Array<WorkspaceRowShowResponse> {
    if (!selectedChild) return childRows
    if (childRows.some((row) => row._id === selectedChild._id)) {
      return childRows
    }
    return [...childRows, selectedChild]
  }
  const childItems = computeChildItems()

  // The early exit comes after every hook: before them, the render where
  // the configuration arrives would have more hooks than the previous one.
  if (!relConfig || !relConfig.field || !relConfig.table) {
    return <RelationshipNotConfigured field={field} />
  }

  const getRowLabel = (row: WorkspaceRowShowResponse): string =>
    resolveRelationshipLabel(row, relConfig)

  let childLabel = ''
  if (selectedChild) childLabel = getRowLabel(selectedChild)
  const selectedSingleLabel = (formField.value ?? [])[0]?.label ?? childLabel

  const selectedParentLabel = parentValue || config.parentFieldSlug
  let emptyRelationshipPlaceholder = m.rows_cascade_select_parent_first({
    parent: selectedParentLabel,
  })
  if (parentValue) {
    emptyRelationshipPlaceholder = m.rows_field_select_placeholder({
      field: resolveFieldLabel(field, 'form').toLowerCase(),
    })
  }

  const handleChildChange = (
    newValue: WorkspaceRowShowResponse | null,
  ): void => {
    if (!newValue) {
      formField.onChange([])
      setChildSearchQuery('')
      return
    }

    setSelectedCache((prev) => mergeById(prev, [newValue]))
    formField.onChange([{ value: newValue._id, label: getRowLabel(newValue) }])
    setChildSearchQuery('')
  }

  const handleCreatedRelatedRow = (row: WorkspaceRowShowResponse): void => {
    setSelectedCache((prev) => mergeById(prev, [row]))
    formField.onChange([{ value: row._id, label: getRowLabel(row) }])
    formField.onBlur()
    void invalidateResources(queryClient, [['relationships']])
  }

  return (
    <React.Fragment>
      <Field
        data-slot="table-row-relationship-field"
        data-testid="table-row-relationship-cascade"
        data-invalid={isInvalid}
      >
        <TableRowFieldLabel
          field={field}
          htmlFor={formField.name}
        />
        <div className="relative">
          <Combobox
            items={childItems}
            filter={null}
            value={selectedChild}
            onValueChange={handleChildChange}
            inputValue={childSearchQuery}
            onInputValueChange={(value, details) =>
              setChildSearchQuery(typedSearch(value, details))
            }
            itemToStringValue={(row: WorkspaceRowShowResponse) => row._id}
            itemToStringLabel={(row: WorkspaceRowShowResponse) =>
              getRowLabel(row)
            }
            disabled={disabled || !parentValue}
          >
            <SingleRowInput
              id={formField.name}
              required={field.required}
              disabled={disabled || !parentValue}
              selectedLabel={selectedSingleLabel}
              emptyPlaceholder={emptyRelationshipPlaceholder}
              search={childSearchQuery}
              hasValue={(formField.value ?? []).length > 0}
            />
            <ComboboxContent>
              <RowLookupOptions
                isLoading={childOptions.isLoading}
                hasNextPage={childOptions.hasNextPage}
                isFetchingNextPage={childOptions.isFetchingNextPage}
                onLoadMore={detached(() => childOptions.fetchNextPage())}
                getLabel={getRowLabel}
              />
              {createRelated.option}
            </ComboboxContent>
          </Combobox>
          {childOptions.isLoading && <ComboboxInputSpinner />}
        </div>
        {isInvalid && (
          <FieldError
            id={errorId}
            errors={errors}
          />
        )}
      </Field>
      {createRelated.renderDialog(handleCreatedRelatedRow)}
    </React.Fragment>
  )
}
