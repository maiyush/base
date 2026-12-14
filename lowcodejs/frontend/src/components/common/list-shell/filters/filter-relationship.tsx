import React from 'react'

import { RowLookupOptions } from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { useRelationshipRowReadPaginatedInfinite } from '#/hooks/tanstack-query/use-relationship-row-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { usePagedCache, useRowsById } from '#/hooks/use-users-by-id'
import { mergeById } from '#/lib/by-id'
import { withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { resolveFieldLabel } from '#/lib/table'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { filterPlaceholder } from './filter-values'
import type { FilterListProps } from './filter-values'

export function FilterRelationship({
  field,
  value,
  onChange,
}: FilterListProps): React.JSX.Element {
  const anchorRef = useComboboxAnchor()
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  const [searchQuery, setSearchQuery] = React.useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 300)

  const relConfig = field.relationship
  const labelSlug = relConfig?.field?.slug

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useRelationshipRowReadPaginatedInfinite({
      tableSlug: relConfig?.table?.slug ?? '',
      fieldSlug: field.slug,
      search: debouncedQuery,
      perPage: 10,
    })

  const {
    rows: allItems,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  const rowLabel = (row: WorkspaceRowShowResponse): string => {
    if (labelSlug) {
      return textOf(row[labelSlug] ?? row._id)
    }
    return row._id
  }

  // The id that came in the URL may be outside the loaded pages; without fetching
  // by id the filter chip showed the ObjectId.
  const fetchedById = useRowsById(
    relConfig?.table?.slug ?? '',
    value,
    selectedCache,
  )

  // An id still without a resolved record (cache, fetch by id or page) does not become a
  // chip: it stays kept separately and comes back along in `onChange`, so the selection
  // made while it resolves does not discard it.

  const selectedItems: Array<WorkspaceRowShowResponse> = value.flatMap((id) => {
    const row =
      selectedCache.get(id) ??
      fetchedById.get(id) ??
      allItems.find((item) => item._id === id)
    if (!row) return []
    return [row]
  })

  const resolved = new Set(selectedItems.map((row) => row._id))
  const pendingIds = value.filter((id) => !resolved.has(id))

  const items = withSelectedItems(allItems, selectedItems)

  if (!relConfig || !relConfig.field || !relConfig.table) {
    return (
      <Field data-slot="filter-relationship">
        <FieldTitle>{resolveFieldLabel(field, 'filter')}</FieldTitle>
        <FieldDescription>
          {m.kit_filter_fields_relationship_not_configured()}
        </FieldDescription>
      </Field>
    )
  }

  const handleChange = (selected: Array<WorkspaceRowShowResponse>): void => {
    if (selected.length > 0) {
      setSelectedCache((prev) => mergeById(prev, selected))
    }
    onChange([...pendingIds, ...selected.map((row) => row._id)])
    if (
      selected.length + pendingIds.length > value.length &&
      searchQuery.trim().length > 0
    ) {
      setSearchQuery('')
    }
  }

  return (
    <Field data-slot="filter-relationship">
      <FieldLabel htmlFor={controlId}>
        {resolveFieldLabel(field, 'filter')}
      </FieldLabel>
      <div className="relative">
        <Combobox
          items={items}
          multiple
          value={selectedItems}
          onValueChange={handleChange}
          inputValue={searchQuery}
          onInputValueChange={setSearchQuery}
          filter={null}
          itemToStringValue={(row: WorkspaceRowShowResponse) => row._id}
          itemToStringLabel={rowLabel}
        >
          <ComboboxChips
            ref={anchorRef}
            data-testid={`filter-relationship-${field.slug}`}
            className="w-full"
          >
            <ComboboxValue>
              {(values: Array<WorkspaceRowShowResponse>): React.ReactNode => {
                let chipsPlaceholder = filterPlaceholder(field)
                if (values.length > 0) {
                  chipsPlaceholder = ''
                }
                return (
                  <React.Fragment>
                    {values.slice(0, 2).map((row) => (
                      <ComboboxChip
                        key={row._id}
                        aria-label={rowLabel(row)}
                      >
                        {rowLabel(row)}
                      </ComboboxChip>
                    ))}
                    {values.length > 2 && (
                      <span className="text-muted-foreground text-xs">
                        +{values.length - 2}
                      </span>
                    )}
                    <ComboboxChipsInput
                      id={controlId}
                      placeholder={chipsPlaceholder}
                    />
                  </React.Fragment>
                )
              }}
            </ComboboxValue>
          </ComboboxChips>
          <ComboboxContent anchor={anchorRef}>
            <RowLookupOptions
              isLoading={isLoading}
              getLabel={rowLabel}
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              onLoadMore={detached(() => fetchNextPage())}
            />
          </ComboboxContent>
        </Combobox>
      </div>
    </Field>
  )
}
