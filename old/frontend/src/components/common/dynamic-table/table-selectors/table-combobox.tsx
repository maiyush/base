import * as React from 'react'

import { ComboboxLoadMore } from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '#/components/ui/combobox'
import { Spinner } from '#/components/ui/spinner'
import { useTableReadPaginatedInfinite } from '#/hooks/tanstack-query/use-table-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useTablesById } from '#/hooks/use-users-by-id'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

type TableComboboxProps = {
  readonly value?: string
  readonly onValueChange?: (value: string, slug?: string) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /** `aria-required` on the input: the outer label already carries the visual mark. */
  readonly required?: boolean
  readonly excludeSlug?: string
  /** Goes to the search field, so the outer `<FieldLabel htmlFor>` points to it. */
  readonly id?: string
  /** Size of each fetched page. */
  readonly perPage?: number
  readonly 'data-testid'?: string
}

export function TableCombobox({
  value = '',
  onValueChange,
  placeholder = m.kit_table_combobox_select_table(),
  className,
  disabled = false,
  required,
  excludeSlug,
  id,
  perPage = 50,
  'data-testid': testId = 'table-combobox',
}: TableComboboxProps): React.JSX.Element {
  // The search goes to the server: filtering only the loaded pages did not find the
  // table outside the first page.
  const [search, setSearch] = React.useState('')
  const debouncedSearch = useDebouncedValue(search, 300)

  const { data, status, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useTableReadPaginatedInfinite({
      perPage,
      search: debouncedSearch || undefined,
    })

  function computeTables(): Array<WorkspaceTableShowResponse> {
    const allTables = data?.pages.flatMap((page) => page.data) ?? []
    if (!excludeSlug) return allTables
    return allTables.filter((t) => t.slug !== excludeSlug)
  }
  const tables = computeTables()

  const knownById = new Map(tables.map((table) => [table._id, table]))
  // The already picked table may be outside the loaded page.
  const fetchedById = useTablesById([value], knownById)

  const selectedTable = knownById.get(value) ?? fetchedById.get(value) ?? null

  // The selected one must be in `items` to have a label (Combobox docs).
  function computeItems(): Array<WorkspaceTableShowResponse> {
    if (!selectedTable || knownById.has(selectedTable._id)) return tables
    return [...tables, selectedTable]
  }
  const items = computeItems()

  return (
    <Combobox
      items={items}
      value={selectedTable}
      onValueChange={(table: WorkspaceTableShowResponse | null) => {
        onValueChange?.(table?._id ?? '', table?.slug)
      }}
      onInputValueChange={setSearch}
      filter={null}
      itemToStringValue={(table: WorkspaceTableShowResponse) => table._id}
      itemToStringLabel={(table: WorkspaceTableShowResponse) => table.name}
      disabled={disabled}
    >
      <ComboboxInput
        data-testid={testId}
        id={id}
        aria-required={required || undefined}
        placeholder={selectedTable?.name || placeholder}
        showClear={!!selectedTable}
        className={className}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {m.kit_table_combobox_no_table_found_try_another()}
        </ComboboxEmpty>
        {status === 'pending' && (
          <div className="flex justify-center p-3">
            <Spinner />
          </div>
        )}
        {status === 'success' && (
          <React.Fragment>
            <ComboboxList>
              {(table: WorkspaceTableShowResponse): React.ReactNode => (
                <ComboboxItem
                  key={table._id}
                  value={table}
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{table.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {table.slug}
                    </span>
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
