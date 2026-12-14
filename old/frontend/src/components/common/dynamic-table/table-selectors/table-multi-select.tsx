import * as React from 'react'

import {
  ComboboxLoadMore,
  ComboboxPending,
} from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { useTableReadPaginatedInfinite } from '#/hooks/tanstack-query/use-table-read-paginated-infinite'
import { usePagedCache, useTablesById } from '#/hooks/use-users-by-id'
import { mergeById } from '#/lib/by-id'
import { withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

type TableMultiSelectProps = {
  readonly value?: Array<string>
  readonly onValueChange?: (
    value: Array<string>,
    tables?: Array<WorkspaceTableShowResponse>,
  ) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
  readonly allowedTableIds?: Array<string>
  /** Goes to the search field, so the outer `<FieldLabel htmlFor>` points to it. */
  readonly id?: string
}

export function TableMultiSelect({
  value = [],
  onValueChange,
  placeholder = m.kit_table_multi_select_select_tables(),
  className,
  disabled = false,
  required,
  allowedTableIds,
  id: inputId,
}: TableMultiSelectProps): React.JSX.Element {
  const anchorRef = useComboboxAnchor()

  let queryParams: { _ids?: Array<string>; perPage: number } = { perPage: 10 }
  if (allowedTableIds?.length) {
    queryParams = { _ids: allowedTableIds, perPage: 10 }
  }

  const { data, status, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useTableReadPaginatedInfinite(queryParams)

  const {
    rows: pageTables,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  // What is already picked and outside the loaded pages is fetched by id;
  // before, the loop below simply left the chip out.
  const fetchedById = useTablesById(value, selectedCache)

  const selectedTables: Array<WorkspaceTableShowResponse> = []
  for (const id of value) {
    const cached = selectedCache.get(id) ?? fetchedById.get(id)
    if (cached) {
      selectedTables.push(cached)
      continue
    }
    const inList = pageTables.find((table) => table._id === id)
    if (inList) selectedTables.push(inList)
  }

  const items = withSelectedItems(pageTables, selectedTables)

  return (
    <Combobox
      items={items}
      multiple
      value={selectedTables}
      onValueChange={(newTables: Array<WorkspaceTableShowResponse>) => {
        if (newTables.length > 0) {
          setSelectedCache((prev) => mergeById(prev, newTables))
        }
        onValueChange?.(
          newTables.map((p) => p._id),
          newTables,
        )
      }}
      itemToStringValue={(table: WorkspaceTableShowResponse) => table._id}
      itemToStringLabel={(table: WorkspaceTableShowResponse) => table.name}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        data-testid="table-multi-select"
        className={className}
      >
        <ComboboxValue>
          {(
            selectedValue: Array<WorkspaceTableShowResponse>,
          ): React.ReactNode => {
            let chipsPlaceholder = placeholder
            if (selectedValue.length > 0) {
              chipsPlaceholder = ''
            }
            return (
              <React.Fragment>
                {selectedValue.map((table) => (
                  <ComboboxChip
                    key={table._id}
                    aria-label={table.name}
                  >
                    {table.name}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={inputId}
                  aria-required={required || undefined}
                  placeholder={chipsPlaceholder}
                />
              </React.Fragment>
            )
          }}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {m.kit_table_multi_select_no_table_found_try_another()}
        </ComboboxEmpty>
        {status === 'pending' && <ComboboxPending />}
        {status !== 'pending' && (
          <React.Fragment>
            <ComboboxList>
              {(table: WorkspaceTableShowResponse): React.ReactNode => (
                <ComboboxItem
                  key={table._id}
                  value={table}
                >
                  <div className="flex flex-1 flex-col">
                    <span className="font-medium">{table.name}</span>
                    {table.description && (
                      <span className="text-muted-foreground text-sm">
                        {table.description}
                      </span>
                    )}
                  </div>
                </ComboboxItem>
              )}
            </ComboboxList>
            <ComboboxLoadMore
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              onLoadMore={detached(() => fetchNextPage())}
            />
          </React.Fragment>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
