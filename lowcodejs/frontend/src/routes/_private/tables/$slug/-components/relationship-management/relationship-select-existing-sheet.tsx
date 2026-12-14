import { CheckIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'

import { DataTableEmpty, DataTablePagination } from '#/components/common/table'
import { Button } from '#/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import {
  relationshipLinksQueryOptions,
  relationshipRowsQueryOptions,
} from '#/integrations/tanstack-query/queries/relationship'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  WorkspaceTableShowResponse as TableRecord,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import {
  isRelatedListField,
  otherIdOf,
  useLinkCreate,
} from './relationship-rows-inline'
import { NestedRowCell } from '../table-cells/field-cell-renderers'

type RelationshipSelectExistingContentProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly relatedTable: TableRecord
  readonly parentTableSlug: string
  readonly relationshipId: string
  readonly side: 'source' | 'target'
  readonly recordId: string
  readonly onChanged: () => void
}

type RelationshipSelectExistingSheetProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  RelationshipSelectExistingContentProps
>

export function RelationshipSelectExistingSheet({
  ref,
  field,
  relatedTable,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  onChanged,
  ...rest
}: RelationshipSelectExistingSheetProps): React.JSX.Element {
  return (
    <Sheet>
      <SheetTrigger
        {...rest}
        ref={ref}
      />
      <SheetContent
        data-slot="relationship-select-existing-sheet"
        side="right"
        className="sm:max-w-2xl gap-0 p-0 flex flex-col"
      >
        <RelationshipSelectExistingSheetContent
          field={field}
          relatedTable={relatedTable}
          parentTableSlug={parentTableSlug}
          relationshipId={relationshipId}
          side={side}
          recordId={recordId}
          onChanged={onChanged}
        />
      </SheetContent>
    </Sheet>
  )
}

function RelationshipSelectExistingSheetContent({
  field,
  relatedTable,
  parentTableSlug,
  relationshipId,
  side,
  recordId,
  onChanged,
}: RelationshipSelectExistingContentProps): React.JSX.Element {
  const { isFieldVisible } = useFieldVisibility()
  const [search, setSearch] = React.useState<string>('')
  const [page, setPage] = React.useState<number>(1)
  const perPage = 10

  const debouncedSearch = useDebouncedValue(search, 300)

  // A new search goes back to the first page: compared during render, not in an
  // effect that painted the old page before fixing it.
  const [seenSearch, setSeenSearch] = React.useState(debouncedSearch)
  if (seenSearch !== debouncedSearch) {
    setSeenSearch(debouncedSearch)
    setPage(1)
  }

  const rowsQuery = useQuery(
    relationshipRowsQueryOptions({
      tableSlug: relatedTable.slug,
      fieldSlug: field.slug,
      search: debouncedSearch || undefined,
      page,
      perPage,
      // Self-relationship: do not offer the record itself as a candidate.
      // No-op when the target table is another one (the _id never shows in the list).
      ...(recordId && { excludeSelfId: recordId }),
    }),
  )

  const linksQuery = useQuery(
    relationshipLinksQueryOptions({
      tableSlug: parentTableSlug,
      relationshipId,
      side,
      recordId,
      page: 1,
      // The API cap is 100; 200 came back 422 and the set stayed empty.
      perPage: 100,
    }),
  )

  const linkedIds: Set<string> = new Set<string>()
  const links = linksQuery.data?.data ?? []
  for (const link of links) {
    linkedIds.add(otherIdOf(link, side))
  }

  const createLink = useLinkCreate(
    { tableSlug: parentTableSlug, relationshipId, side, recordId },
    onChanged,
  )

  const columnFields: Array<WorkspaceFieldShowResponse> = (
    relatedTable.fields ?? []
  ).filter(
    (f: WorkspaceFieldShowResponse): boolean =>
      isRelatedListField(f) && isFieldVisible(f, 'list'),
  )

  const rows = rowsQuery.data?.data ?? []
  const meta = rowsQuery.data?.meta ?? {
    total: 0,
    page,
    perPage,
    lastPage: 1,
    firstPage: 1,
  }

  function handleLink(row: WorkspaceRowShowResponse): void {
    const otherId = String(row._id ?? '')
    if (!otherId || linkedIds.has(otherId) || createLink.isPending) return
    createLink.mutate({ otherId })
  }

  return (
    <React.Fragment>
      <SheetHeader className="px-4 pt-4 pb-0">
        <SheetTitle>
          {m.fields_relationship_select_existing_sheet_link_existing()}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {m.fields_relationship_select_existing_sheet_select_existing_record_link()}
        </SheetDescription>
      </SheetHeader>

      <div className="px-4 py-3">
        <InputGroup>
          <InputGroupInput
            aria-label={m.fields_relationship_select_existing_sheet_search_records()}
            placeholder={m.fields_relationship_select_existing_sheet_search()}
            value={search}
            onChange={(e: React.ChangeEvent<HTMLInputElement>): void => {
              setSearch(e.target.value)
            }}
          />
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
        </InputGroup>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="px-4">
          {rowsQuery.isLoading && (
            <div className="flex items-center justify-center py-8">
              <Spinner className="opacity-50" />
            </div>
          )}

          {!rowsQuery.isLoading && (
            <div className="w-full overflow-x-auto border rounded-md">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent">
                    {columnFields.map((cf) => (
                      <TableHead
                        key={cf._id}
                        className="h-auto px-4 py-2 text-xs text-muted-foreground"
                      >
                        {cf.name}
                      </TableHead>
                    ))}
                    <TableHead className="h-auto w-16 px-4 py-2">
                      <span className="sr-only">{m.common_actions()}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={columnFields.length + 1}
                        className="whitespace-normal"
                      >
                        <DataTableEmpty
                          title={m.fields_relationship_select_existing_sheet_no_record_found_try_another()}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                  {rows.map((row) => {
                    const rowId = String(row._id ?? '')
                    const alreadyLinked = linkedIds.has(rowId)
                    return (
                      <TableRow key={rowId}>
                        {columnFields.map((cf) => (
                          <TableCell
                            key={cf._id}
                            className="px-4 py-2 whitespace-normal"
                          >
                            <NestedRowCell
                              field={cf}
                              row={row}
                            />
                          </TableCell>
                        ))}
                        <TableCell className="w-16 px-4 py-2">
                          {alreadyLinked && (
                            <React.Fragment>
                              <CheckIcon
                                aria-hidden="true"
                                className="size-4 text-muted-foreground mx-auto"
                              />
                              <span className="sr-only">
                                {m.fields_relationship_select_existing_sheet_already_linked()}
                              </span>
                            </React.Fragment>
                          )}
                          {!alreadyLinked && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={createLink.isPending}
                              onClick={(): void => handleLink(row)}
                            >
                              {m.fields_relationship_select_existing_sheet_link()}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </ScrollArea>

      {meta.total > perPage && (
        <div className="px-4 py-3 border-t">
          <DataTablePagination
            meta={meta}
            page={page}
            perPage={perPage}
            onPageChange={(nextPage: number): void => setPage(nextPage)}
            onPerPageChange={(): void => undefined}
          />
        </div>
      )}
    </React.Fragment>
  )
}
