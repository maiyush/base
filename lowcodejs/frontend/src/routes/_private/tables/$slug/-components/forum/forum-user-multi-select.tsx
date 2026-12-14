import React from 'react'

import { UserLookupOptions } from '#/components/common/dynamic-field/table-row-user-field'
import { HiddenChipsCount } from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Skeleton } from '#/components/ui/skeleton'
import { useUserLookupReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-lookup-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { usePagedCache, useUsersById } from '#/hooks/use-users-by-id'
import { mergeById } from '#/lib/by-id'
import { withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserLookupResponse } from '@lowcodejs/shared'

type ForumUserMultiSelectProps = {
  readonly value: ReadonlyArray<string>
  readonly onChange: (value: Array<string>) => void
  readonly onSelectedUsersChange?: (
    users: Array<AdministratorUserLookupResponse>,
  ) => void
  readonly disabled?: boolean
  readonly placeholder?: string
  /** Links the search field to the caller `FieldLabel`. */
  readonly id?: string
  /** Accessible name when there is no visible label. */
  readonly 'aria-label'?: string
}

export function ForumUserMultiSelect({
  value,
  onChange,
  onSelectedUsersChange,
  disabled,
  placeholder,
  id,
  'aria-label': ariaLabel,
}: ForumUserMultiSelectProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = React.useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 300)
  const anchorRef = useComboboxAnchor()

  // `/users/lookup`, not `/users/paginated`: whoever writes in the forum does not
  // need MANAGE_USERS (VIEW-FORUM-01a). The route already returns only active ones.
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserLookupReadPaginatedInfinite({
      perPage: 10,
      search: debouncedQuery || undefined,
    })

  const {
    rows: users,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  // Whoever is selected and outside the loaded pages is fetched by id;
  // before, the filter below simply **dropped** the chip.
  const fetchedById = useUsersById(value, selectedCache)

  const selectedUsers = value
    .map((userId) => selectedCache.get(userId) ?? fetchedById.get(userId))
    .filter((item): item is AdministratorUserLookupResponse => Boolean(item))

  const items = withSelectedItems(users, selectedUsers)

  return (
    // The `data-testid` on the Combobox (Root) does not reach the DOM: the Root renders no
    // element. The selector is recognized by the wrapper (VIEW-FORUM-01).
    <div
      data-slot="forum-user-multi-select"
      data-testid="forum-user-multi-select"
    >
      <Combobox
        items={items}
        multiple
        value={selectedUsers}
        onValueChange={(selected) => {
          setSelectedCache((prev) => mergeById(prev, selected))
          onChange(selected.map((user) => user._id))
          onSelectedUsersChange?.(selected)
        }}
        inputValue={searchQuery}
        onInputValueChange={setSearchQuery}
        itemToStringValue={(user: AdministratorUserLookupResponse) => user._id}
        itemToStringLabel={(user: AdministratorUserLookupResponse) => user.name}
        // The search is on the server: the local filter hid what the API brought.
        filter={null}
        disabled={disabled}
      >
        <ComboboxChips ref={anchorRef}>
          <ComboboxValue>
            {(
              values: Array<AdministratorUserLookupResponse>,
            ): React.ReactNode => {
              let inputPlaceholder: string =
                placeholder ?? m.views_forum_mention_users()
              if (values.length > 0) inputPlaceholder = ''
              return (
                <React.Fragment>
                  {values.slice(0, 3).map((user) => (
                    <ComboboxChip
                      key={user._id}
                      aria-label={user.name}
                    >
                      {user.name}
                    </ComboboxChip>
                  ))}
                  <HiddenChipsCount count={values.length - 3} />
                  <ComboboxChipsInput
                    id={id}
                    aria-label={ariaLabel}
                    placeholder={inputPlaceholder}
                  />
                </React.Fragment>
              )
            }}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchorRef}>
          <UserLookupOptions
            isLoading={isLoading}
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onLoadMore={detached(() => fetchNextPage())}
            pending={
              <div className="p-3">
                <Skeleton className="h-6 w-full" />
              </div>
            }
          />
        </ComboboxContent>
      </Combobox>
    </div>
  )
}
