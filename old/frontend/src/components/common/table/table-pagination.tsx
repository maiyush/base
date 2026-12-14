import {
  CaretDoubleLeftIcon,
  CaretDoubleRightIcon,
  CaretLeftIcon,
  CaretRightIcon,
} from '@phosphor-icons/react'
import * as React from 'react'

import { Button } from '#/components/ui/button'
import {
  PaginationContent,
  PaginationItem,
  Pagination as PaginationRoot,
} from '#/components/ui/pagination'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { PER_PAGE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { PaginationMeta } from '@lowcodejs/shared'

type Props = {
  readonly meta: PaginationMeta
  readonly page?: number
  readonly perPage?: number
  readonly onPageChange: (page: number) => void
  readonly onPerPageChange: (perPage: number) => void
}

export function DataTablePagination({
  meta,
  page: pageProp,
  perPage: perPageProp,
  onPageChange,
  onPerPageChange,
}: Props): React.JSX.Element {
  const page = Math.max(1, Number(pageProp || meta.page || 1))
  const perPage = Math.max(1, Number(perPageProp || meta.perPage || 50))
  const lastPage = Math.max(1, Number(meta.lastPage || 1))
  // Pagination appears more than once on the same screen (desktop and mobile), and
  // a fixed id would repeat; `useId` ties the label to the trigger without colliding.
  const perPageLabelId = React.useId()

  return (
    <PaginationRoot
      data-testid="pagination"
      className="flex flex-col lg:flex-row w-full justify-between shrink-0 gap-2"
    >
      <div className="inline-flex gap-2 items-center ">
        <span
          id={perPageLabelId}
          className="inline-flex flex-1"
        >
          {m.kit_table_pagination_items_per_page()}
        </span>
        <Select
          items={PER_PAGE_OPTIONS}
          // Controlled: `perPage` changes after mount (the `meta` arrives, the
          // URL changes), and `defaultValue` was ignored with a Base UI warning.
          value={String(perPage)}
          onValueChange={(value) => {
            onPerPageChange(Number(value))
          }}
        >
          <SelectTrigger
            data-testid="pagination-per-page-select"
            aria-labelledby={perPageLabelId}
            className="w-45"
          >
            <SelectValue placeholder={m.kit_table_pagination_select_option()} />
          </SelectTrigger>
          <SelectContent />
        </Select>
      </div>

      <div className="inline-flex gap-8 items-center">
        {/* State text, not a control label: a `<label>` without a field
            names nothing. `aria-live` announces the page change. */}
        <span
          aria-live="polite"
          aria-atomic
          data-testid="pagination-page-status"
          className="inline-flex flex-1 gap-1"
        >
          {m.kit_table_pagination_page()} <strong>{page}</strong>{' '}
          {lastPage > 1 && (
            <>
              /<strong>{lastPage}</strong>
            </>
          )}
        </span>
        <PaginationContent className="justify-between w-45 ">
          <PaginationItem>
            <Button
              aria-label={m.kit_table_pagination_first_page()}
              data-testid="pagination-first-btn"
              variant="outline"
              size="icon"
              disabled={page === 1}
              onClick={() => onPageChange(1)}
            >
              <CaretDoubleLeftIcon />
            </Button>
          </PaginationItem>
          <PaginationItem>
            <Button
              aria-label={m.kit_table_pagination_previous_page()}
              data-testid="pagination-prev-btn"
              variant="outline"
              size="icon"
              disabled={page === 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              <CaretLeftIcon />
            </Button>
          </PaginationItem>
          <PaginationItem>
            <Button
              aria-label={m.kit_table_pagination_next_page()}
              data-testid="pagination-next-btn"
              variant="outline"
              size="icon"
              disabled={page === lastPage}
              onClick={() => onPageChange(Math.min(lastPage, page + 1))}
            >
              <CaretRightIcon />
            </Button>
          </PaginationItem>
          <PaginationItem>
            <Button
              aria-label={m.kit_table_pagination_last_page()}
              data-testid="pagination-last-btn"
              variant="outline"
              size="icon"
              disabled={page === lastPage}
              onClick={() => onPageChange(lastPage)}
            >
              <CaretDoubleRightIcon />
            </Button>
          </PaginationItem>
        </PaginationContent>
      </div>
    </PaginationRoot>
  )
}
