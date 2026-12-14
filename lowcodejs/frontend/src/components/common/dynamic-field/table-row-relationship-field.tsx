import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'

import {
  HiddenChipsCount,
  RowLookupOptions,
} from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Field, FieldDescription, FieldError } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useRelationshipRowReadPaginatedInfinite } from '#/hooks/tanstack-query/use-relationship-row-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useExtensionActive } from '#/hooks/use-session'
import { usePagedCache, useRowsById } from '#/hooks/use-users-by-id'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { cascadeDropdownConfigQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { mergeById } from '#/lib/by-id'
import { cn } from '#/lib/cn'
import {
  splitVisibleChips,
  typedSearch,
  withSelectedItems,
} from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { resolveRelationshipLabel } from '#/lib/relationship-label'
import type { SearchableOption } from '#/lib/row-form-value'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { CascadeRelationshipField } from './cascade-relationship-field'
import {
  ComboboxInputSpinner,
  RelationshipNotConfigured,
  SingleRowInput,
  useRelatedRowCreate,
} from './relationship-combobox-parts'
import { TableRowFieldLabel } from './table-row-field-label'

export type TableRowRelationshipFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
  readonly tableSlug?: string
  readonly rowId?: string
}

function DefaultRelationshipField({
  field,
  disabled,
  rowId,
}: TableRowRelationshipFieldProps): React.JSX.Element {
  const queryClient = useQueryClient()
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<Array<SearchableOption>>('DefaultRelationshipField')
  const anchorRef = useComboboxAnchor()

  const [searchQuery, setSearchQuery] = React.useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 300)

  const relConfig = field.relationship
  const isMultiple = field.multiple
  const relatedTable = useQuery(tableQueryOptions(relConfig?.table?.slug ?? ''))
  const createRelated = useRelatedRowCreate(field, disabled, relatedTable.data)

  const maxLinks = relConfig?.max ?? null

  // excludeLinked: on in 1:1 relationships (single + mirror single) with PIVOT
  const shouldExcludeLinked =
    !isMultiple &&
    !relConfig?.mirror?.multiple &&
    Boolean(relConfig?.relationshipId)
  let excludeSide: 'source' | 'target' = 'target'
  if (relConfig?.side === 'target') excludeSide = 'source'

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useRelationshipRowReadPaginatedInfinite({
      tableSlug: relConfig?.table?.slug ?? '',
      fieldSlug: field.slug,
      search: debouncedQuery,
      perPage: 10,
      // Self-relationship: do not offer the record itself as a candidate.
      // No-op when the target table is another one (the _id never shows in the list).
      ...(rowId && { excludeSelfId: rowId }),
      ...(shouldExcludeLinked && {
        excludeLinked: true,
        relationshipId: relConfig?.relationshipId ?? undefined,
        excludeSide,
        ...(rowId && { excludeForRecordId: rowId }),
      }),
    })

  const {
    rows: allItems,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  // The already saved link may point to a record outside the loaded
  // pages; without fetching by id the `filter` below dropped the chip.
  const selectedIds = (formField.value ?? []).map((opt) => opt.value)
  const fetchedById = useRowsById(
    relConfig?.table?.slug ?? '',
    selectedIds,
    selectedCache,
  )

  // The cache rows come first: the chip stays while the search filters the list.

  const selectedItems = (formField.value ?? [])
    .map((opt) => {
      const cached = selectedCache.get(opt.value) ?? fetchedById.get(opt.value)
      if (cached) return cached
      return allItems.find((row) => row._id === opt.value) ?? null
    })
    .filter((row): row is WorkspaceRowShowResponse => row !== null)

  const isAtMax =
    maxLinks !== null && isMultiple && selectedItems.length >= maxLinks

  let comboboxPlaceholder = m.rows_field_add_placeholder({
    field: resolveFieldLabel(field, 'form').toLowerCase(),
  })
  if (isAtMax)
    comboboxPlaceholder = m.rows_table_row_relationship_field_limit_reached({
      count: maxLinks,
    })

  const items = withSelectedItems(allItems, selectedItems)

  if (!relConfig || !relConfig.field || !relConfig.table) {
    return <RelationshipNotConfigured field={field} />
  }

  const getRowLabel = (row: WorkspaceRowShowResponse): string =>
    resolveRelationshipLabel(row, relConfig, relatedTable.data?.fields)

  const handleMultipleChange = (
    rowList: Array<WorkspaceRowShowResponse>,
  ): void => {
    if (rowList.length > 0) {
      setSelectedCache((prev) => mergeById(prev, rowList))
    }

    const newValues = rowList.map((row) => ({
      value: row._id,
      label: getRowLabel(row),
    }))
    formField.onChange(newValues)
    setSearchQuery('')
  }

  const handleSingleChange = (
    newValue: WorkspaceRowShowResponse | null,
  ): void => {
    if (!newValue) {
      formField.onChange([])
      setSearchQuery('')
      return
    }

    setSelectedCache((prev) => mergeById(prev, [newValue]))
    formField.onChange([{ value: newValue._id, label: getRowLabel(newValue) }])
    setSearchQuery('')
  }

  const handleCreatedRelatedRow = (row: WorkspaceRowShowResponse): void => {
    setSelectedCache((prev) => mergeById(prev, [row]))

    const option = {
      value: row._id,
      label: getRowLabel(row),
    }

    if (isMultiple) {
      const currentValue = formField.value ?? []
      const alreadyLinked = currentValue.some(
        (item) => item.value === option.value,
      )
      let nextValue = [...currentValue, option]
      if (alreadyLinked) nextValue = currentValue
      formField.onChange(nextValue)
    } else {
      formField.onChange([option])
      setSearchQuery('')
    }

    // Does not fire blur here: forcing the parent form auto-save at the moment the
    // "novo registro" modal closes caused a refresh that closed the modal.
    // The value was already applied by `onChange` and will be saved on the next natural
    // blur or on the auto-save interval.
    void invalidateResources(queryClient, [['relationships']])
  }

  // Prefers recomputing the label from the populated record (resolves dropdowns
  // and relationship titles correctly). Only uses the stored label when
  // the record is not in the cache (e.g. edit with the option outside the current page).
  let selectedSingleLabel = ''
  if (selectedItems[0]) {
    selectedSingleLabel = getRowLabel(selectedItems[0])
  }
  if (!selectedSingleLabel) {
    selectedSingleLabel = (formField.value ?? [])[0]?.label ?? ''
  }

  if (isMultiple) {
    // Multiple select mode: combobox with chips integrated in the input (linked ones
    // become chips, first 2 + "+N"; typing searches; inline create). The ids go
    // in the payload and become links on the backend (persist/dual-write).
    return (
      <React.Fragment>
        <Field
          data-slot="table-row-relationship-field"
          data-testid="table-row-relationship"
          data-invalid={isInvalid}
        >
          <TableRowFieldLabel
            field={field}
            htmlFor={formField.name}
          />
          <div className="relative">
            <Combobox
              multiple
              items={items}
              filter={null}
              value={selectedItems}
              onValueChange={handleMultipleChange}
              inputValue={searchQuery}
              onInputValueChange={setSearchQuery}
              itemToStringValue={(row: WorkspaceRowShowResponse) => row._id}
              itemToStringLabel={(row: WorkspaceRowShowResponse) =>
                getRowLabel(row)
              }
              disabled={disabled || isAtMax}
            >
              <ComboboxChips ref={anchorRef}>
                <ComboboxValue>
                  {(
                    values: Array<WorkspaceRowShowResponse>,
                  ): React.ReactNode => {
                    const { visible, hiddenCount } = splitVisibleChips(
                      values,
                      field.visibleChipsLimit,
                    )
                    return (
                      <React.Fragment>
                        {visible.map((row) => (
                          <ComboboxChip
                            key={row._id}
                            aria-label={getRowLabel(row)}
                          >
                            {getRowLabel(row)}
                          </ComboboxChip>
                        ))}
                        <HiddenChipsCount
                          count={hiddenCount}
                          size="sm"
                        />
                      </React.Fragment>
                    )
                  }}
                </ComboboxValue>
                <ComboboxChipsInput
                  id={formField.name}
                  aria-required={field.required || undefined}
                  placeholder={comboboxPlaceholder}
                />
              </ComboboxChips>
              <ComboboxContent anchor={anchorRef}>
                <RowLookupOptions
                  isLoading={isLoading}
                  hasNextPage={hasNextPage}
                  isFetchingNextPage={isFetchingNextPage}
                  onLoadMore={detached(() => fetchNextPage())}
                  getLabel={getRowLabel}
                />
                {createRelated.option}
              </ComboboxContent>
            </Combobox>
            {isLoading && <ComboboxInputSpinner />}
          </div>
          {maxLinks !== null && (
            <FieldDescription
              className={cn('text-xs', isAtMax && 'text-destructive')}
            >
              {selectedItems.length}/{maxLinks}{' '}
              {m.rows_table_row_relationship_field_links({ count: maxLinks })}
            </FieldDescription>
          )}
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

  return (
    <React.Fragment>
      <Field
        data-slot="table-row-relationship-field"
        data-testid="table-row-relationship"
        data-invalid={isInvalid}
      >
        <TableRowFieldLabel
          field={field}
          htmlFor={formField.name}
        />
        <div className="relative">
          <Combobox
            items={items}
            filter={null}
            value={selectedItems[0] ?? null}
            onValueChange={handleSingleChange}
            inputValue={searchQuery}
            onInputValueChange={(value, details) =>
              setSearchQuery(typedSearch(value, details))
            }
            itemToStringValue={(row: WorkspaceRowShowResponse) => row._id}
            itemToStringLabel={(row: WorkspaceRowShowResponse) =>
              getRowLabel(row)
            }
            disabled={disabled}
          >
            <SingleRowInput
              id={formField.name}
              required={field.required}
              selectedLabel={selectedSingleLabel}
              emptyPlaceholder={m.rows_field_select_placeholder({
                field: resolveFieldLabel(field, 'form').toLowerCase(),
              })}
              search={searchQuery}
              hasValue={(formField.value ?? []).length > 0}
            />
            <ComboboxContent>
              <RowLookupOptions
                isLoading={isLoading}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                onLoadMore={detached(() => fetchNextPage())}
                getLabel={getRowLabel}
              />
              {createRelated.option}
            </ComboboxContent>
          </Combobox>
          {isLoading && <ComboboxInputSpinner />}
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

export function TableRowRelationshipField({
  field,
  disabled,
  tableSlug,
  rowId,
}: TableRowRelationshipFieldProps): React.JSX.Element {
  // With the plugin inactive the API answers 404 EXTENSION_NOT_ACTIVE: does not ask.
  const cascadeActive = useExtensionActive('cascade-dropdown')
  const cascadeConfig = useQuery({
    ...cascadeDropdownConfigQueryOptions(tableSlug ?? '', field._id),
    enabled: cascadeActive && Boolean(tableSlug) && Boolean(field._id),
  })

  if (
    cascadeConfig.isLoading &&
    tableSlug &&
    field.type === FIELD_TYPE.RELATIONSHIP &&
    !field.multiple
  ) {
    return (
      <Field data-slot="table-row-relationship-field">
        <TableRowFieldLabel field={field} />
        <div
          role="status"
          className="flex min-h-9 items-center gap-2 rounded-md border px-3 text-sm text-muted-foreground"
        >
          <Spinner
            aria-hidden
            className="opacity-50"
          />
          <span>
            {m.rows_table_row_relationship_field_loading_configuration()}
          </span>
        </div>
      </Field>
    )
  }

  if (cascadeConfig.data?.enabled && tableSlug && !field.multiple) {
    return (
      <CascadeRelationshipField
        field={field}
        disabled={disabled}
        tableSlug={tableSlug}
        config={cascadeConfig.data}
      />
    )
  }

  return (
    <DefaultRelationshipField
      field={field}
      disabled={disabled}
      tableSlug={tableSlug}
      rowId={rowId}
    />
  )
}
