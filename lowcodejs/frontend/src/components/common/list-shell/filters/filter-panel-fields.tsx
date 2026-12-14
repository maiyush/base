import { useSearch } from '@tanstack/react-router'
import * as React from 'react'

import { ExtensionSlot } from '#/components/common/extension-slot'
import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import type { useFilterState } from './filter-fields'
import { FilterFieldsForm } from './filter-fields'

/**
 * The core of the filters panel, the same in both variants: the extensions slot
 * plus the fields. What changes between them is only the frame (header and footer),
 * because in the Sheet the buttons go inside `SheetClose` and in the desktop panel
 * they do not.
 *
 * The state (`useFilterState`) stays in each variant on purpose: only one of them
 * is mounted at a time, and the real filter lives in the URL search params.
 * It arrives here whole, and the fields read from it what they need.
 */
type FilterPanelFieldsProps = {
  readonly fields: ReadonlyArray<FilterField>
  readonly filter: ReturnType<typeof useFilterState>
  /** Focused table; the `table.filters` slot uses it to apply the tableScope. */
  readonly table?: WorkspaceTableShowResponse
}

export function FilterPanelFields({
  fields,
  filter,
  table,
}: FilterPanelFieldsProps): React.JSX.Element {
  const search = useSearch({ strict: false })

  return (
    <React.Fragment>
      <ExtensionSlot
        id="table.filters"
        context={{ table, fields }}
      />
      <FilterFieldsForm
        fields={fields}
        filterValues={filter.filterValues}
        setFilterValues={filter.setFilterValues}
        removeFilter={filter.removeFilter}
        handleMultiValueChange={filter.handleMultiValueChange}
        search={search}
      />
    </React.Fragment>
  )
}
