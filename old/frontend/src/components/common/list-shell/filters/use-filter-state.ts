import { useNavigate, useSearch } from '@tanstack/react-router'
import React from 'react'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { FIELD_TYPE } from '#/lib/entity'
import { rawText } from '#/lib/list-search'
import { parseLocalISO, toLocalISODay } from '#/lib/local-calendar'
import { ROW_FILTER } from '@lowcodejs/shared'
import type { RowRawFilters } from '@lowcodejs/shared'

import {
  DATE_FILTER_TYPES,
  ID_LIST_FILTER_TYPES,
  LIST_FILTER_TYPES,
  TEXT_FILTER_TYPES,
  dateEmptyKey,
  filterDate,
  filterList,
  filterText,
  isDateEmpty,
} from './filter-values'
import type { FilterValues } from './filter-values'

type UseFilterStateReturn = {
  readonly filterValues: FilterValues
  readonly setFilterValues: React.Dispatch<React.SetStateAction<FilterValues>>
  readonly handleSubmit: () => void
  readonly handleClear: () => void
  readonly removeFilter: (key: string) => void
  readonly handleMultiValueChange: (
    field: FilterField,
    value: Array<string>,
  ) => void
  readonly activeFiltersCount: number
}

export function useFilterState(
  fields: ReadonlyArray<FilterField>,
  options?: { readonly closeOnSubmit?: boolean; readonly onClose?: () => void },
): UseFilterStateReturn {
  const navigate = useNavigate()
  const search = useSearch({ strict: false })

  const fieldsKey = fields.map((f) => f.slug).join(',')

  function valuesFromSearch(current: typeof search): FilterValues {
    const initialValues: FilterValues = {}
    for (const field of fields) {
      const fieldValue = rawText(current[field.slug])
      if (fieldValue !== undefined) {
        if (LIST_FILTER_TYPES.has(field.type)) {
          initialValues[field.slug] = {
            kind: 'list',
            value: fieldValue.split(','),
          }
        } else {
          initialValues[field.slug] = { kind: 'text', value: fieldValue }
        }
      }

      if (DATE_FILTER_TYPES.has(field.type)) {
        if (isDateEmpty(current[dateEmptyKey(field.slug)])) {
          initialValues[dateEmptyKey(field.slug)] = {
            kind: 'text',
            value: ROW_FILTER.DATE_EMPTY,
          }
        }

        const initialDateStr = rawText(current[`${field.slug}-initial`])
        const finalDateStr = rawText(current[`${field.slug}-final`])

        if (initialDateStr !== undefined || finalDateStr !== undefined) {
          let startDate: Date | null = null
          if (initialDateStr !== undefined) {
            startDate = parseLocalISO(initialDateStr)
          }
          let endDate: Date | null = null
          if (finalDateStr !== undefined) {
            endDate = parseLocalISO(finalDateStr)
          }
          initialValues[field.slug] = {
            kind: 'date',
            value: { startDate, endDate },
          }
        }
      }
    }
    return initialValues
  }

  const [filterValues, setFilterValues] = React.useState<FilterValues>(() =>
    valuesFromSearch(search),
  )

  // Resyncs the draft with the URL when the search or the *set* of
  // fields changes (`fieldsKey`; the `fields` array arrives new on every parent
  // render). During render, with no effect: "adjust state when a prop
  // changes" (react.dev/learn/you-might-not-need-an-effect).
  const [syncedWith, setSyncedWith] = React.useState({ fieldsKey, search })
  if (syncedWith.fieldsKey !== fieldsKey || syncedWith.search !== search) {
    setSyncedWith({ fieldsKey, search })
    setFilterValues(valuesFromSearch(search))
  }

  const handleSubmit = (): void => {
    const filters: Record<string, string | undefined> = {}

    // Every fields key starts from `undefined`: a cleared filter leaves the URL.
    for (const field of fields) {
      filters[field.slug] = undefined
      if (DATE_FILTER_TYPES.has(field.type)) {
        filters[`${field.slug}-initial`] = undefined
        filters[`${field.slug}-final`] = undefined
        filters[dateEmptyKey(field.slug)] = undefined
      }
    }

    for (const field of fields) {
      const value = filterValues[field.slug]

      const text = filterText(value)
      if (TEXT_FILTER_TYPES.has(field.type) && text) {
        filters[field.slug] = text
      }

      const list = filterList(value)
      if (field.type === FIELD_TYPE.CATEGORY && list.length > 0) {
        filters[field.slug] = list.join(',')
      }

      const isIdList =
        field.type === FIELD_TYPE.DROPDOWN ||
        ID_LIST_FILTER_TYPES.has(field.type)
      if (isIdList) {
        const values = list.filter(Boolean)
        if (values.length > 0) {
          filters[field.slug] = values.join(',')
        }
      }

      const dateIsEmpty = isDateEmpty(
        filterText(filterValues[dateEmptyKey(field.slug)]),
      )
      if (DATE_FILTER_TYPES.has(field.type) && dateIsEmpty) {
        filters[dateEmptyKey(field.slug)] = ROW_FILTER.DATE_EMPTY
      }

      if (DATE_FILTER_TYPES.has(field.type) && !dateIsEmpty) {
        const dateValue = filterDate(filterValues[field.slug])

        if (dateValue?.startDate) {
          filters[`${field.slug}-initial`] = toLocalISODay(dateValue.startDate)
        }
        if (dateValue?.endDate) {
          filters[`${field.slug}-final`] = toLocalISODay(dateValue.endDate)
        }
      }
    }

    void navigate({
      to: '.',
      search: (state) => ({
        ...state,
        ...filters,
        page: 1,
      }),
    })

    if (options?.closeOnSubmit) {
      options.onClose?.()
    }
  }

  const handleClear = (): void => {
    void navigate({
      to: '.',
      // Clears only what the form fills. The rest of the URL (order,
      // error logs `resolved`, trash, items per page) is not a
      // filter of this panel and was left along the way.
      search: (state) => {
        const next: RowRawFilters = {
          ...state,
          page: 1,
          search: undefined,
        }
        for (const field of fields) {
          next[field.slug] = undefined
          next[`${field.slug}-initial`] = undefined
          next[`${field.slug}-final`] = undefined
          next[dateEmptyKey(field.slug)] = undefined
        }
        return next
      },
    })
    setFilterValues({})
    if (options?.closeOnSubmit) {
      options.onClose?.()
    }
  }

  const removeFilter = (key: string): void => {
    void navigate({
      to: '.',
      search: (state) => ({
        ...state,
        [key]: undefined,
        page: 1,
      }),
    })
    setFilterValues((prev) => ({ ...prev, [key]: undefined }))
  }

  // Dropdown/category accept multiple values and are persisted as CSV in the URL.
  // When removing a chip, we need to reflect that right away in the listing;
  // additions still wait for the Pesquisar button.
  const handleMultiValueChange = (
    field: FilterField,
    value: Array<string>,
  ): void => {
    const applied = rawText(search[field.slug])
    let appliedTokens: Array<string> = []
    if (applied) appliedTokens = applied.split(',')
    const isRemoval = value.length < appliedTokens.length

    setFilterValues((prev) => ({
      ...prev,
      [field.slug]: { kind: 'list', value },
    }))

    if (!isRemoval) return

    void navigate({
      to: '.',
      search: (state) => {
        let slugValue: string | undefined
        if (value.length > 0) slugValue = value.join(',')
        return { ...state, [field.slug]: slugValue, page: 1 }
      },
    })
  }

  const activeFiltersCount = getActiveFiltersCount(fields, search)

  return {
    filterValues,
    setFilterValues,
    handleSubmit,
    handleClear,
    removeFilter,
    handleMultiValueChange,
    activeFiltersCount,
  }
}

export function getActiveFiltersCount(
  fields: ReadonlyArray<FilterField>,
  search: RowRawFilters,
): number {
  const fieldsCount = fields.filter((f) => {
    return (
      search[f.slug] ||
      search[`${f.slug}-initial`] ||
      search[`${f.slug}-final`] ||
      search[dateEmptyKey(f.slug)]
    )
  }).length
  // The search only counts separately when it is not one of the fields: in the lists where the
  // "Nome" filter has the `search` slug, the same search went into both counts.
  const searchIsField = fields.some((f) => f.slug === 'search')
  return fieldsCount + Number(Boolean(search.search) && !searchIsField)
}
