import React from 'react'

import { ComboboxLoadMore } from '#/components/common/option-combobox'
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
import { Skeleton } from '#/components/ui/skeleton'
import { useUserReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { usePagedCache } from '#/hooks/use-users-by-id'
import { mergeById } from '#/lib/by-id'
import { withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { USER_STATUS } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type { UserRef } from '@lowcodejs/shared'

type MemberMultiSelectProps = {
  value: Array<string>
  onChange: (value: Array<string>) => void
  /**
   * Already existing members (with name/email) to seed the cache; without this, the
   * combobox cannot render chips of users not fetched yet.
   */
  initialUsers?: Array<UserRef>
  disabled?: boolean
  placeholder?: string
  /** Goes to the search field, so the outer `<Label htmlFor>` points to it. */
  id?: string
}

/**
 * Members multi-select based on `ForumUserMultiSelect`, but it accepts
 * `initialUsers` to seed the selection cache. That fixes the case of
 * **editing** a channel: the saved members show up immediately as chips.
 *
 * **It is not the `UserMultiSelect` from `components/common/selectors`**, and must not
 * become it: the permission scope is different. That one reads `/users/lookup` (session
 * only, workspace members) or, with `installationScope`, the whole
 * installation; this one reads the workspace `/users/paginated`, active accounts only, and seeds
 * the already saved members. Swapping one for the other changes who shows up in the list.
 */
export function MemberMultiSelect({
  value,
  onChange,
  initialUsers,
  disabled,
  placeholder,
  id: inputId,
}: MemberMultiSelectProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = React.useState('')
  const anchorRef = useComboboxAnchor()

  const debouncedQuery = useDebouncedValue(searchQuery, 300)

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserReadPaginatedInfinite({
      perPage: 10,
      search: debouncedQuery || undefined,
      status: USER_STATUS.ACTIVE,
    })
  const {
    rows: users,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache<UserRef>(data?.pages)

  // The saved members fill what the cache does not know yet, derived on render: an
  // effect copying them into the cache left the first render (SSR included) without
  // chips (_standards/frontend.md §2).
  const selectedUsers = value
    .map(
      (id) =>
        selectedCache.get(id) ?? initialUsers?.find((user) => user._id === id),
    )
    .filter((item) => item !== undefined)

  const items = withSelectedItems(users, selectedUsers)

  return (
    <Combobox
      items={items}
      filter={null}
      multiple
      value={selectedUsers}
      onValueChange={(selected: Array<UserRef>) => {
        setSelectedCache((prev) => mergeById(prev, selected))
        onChange(selected.map((user) => user._id))
      }}
      inputValue={searchQuery}
      onInputValueChange={setSearchQuery}
      itemToStringValue={(user: UserRef) => user._id}
      itemToStringLabel={(user: UserRef) => user.name}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        data-testid="senhas-member-multi-select"
      >
        <ComboboxValue>
          {(values: Array<UserRef>): React.ReactNode => (
            <React.Fragment>
              {values.slice(0, 3).map((user) => (
                <ComboboxChip
                  key={user._id}
                  aria-label={user.name}
                >
                  {user.name}
                </ComboboxChip>
              ))}
              {values.length > 3 && (
                <span className="text-muted-foreground text-xs">
                  +{values.length - 3}
                </span>
              )}
              <ComboboxChipsInput
                id={inputId}
                placeholder={
                  (values.length === 0 &&
                    (placeholder ??
                      m.queue_member_multi_select_add_members())) ||
                  ''
                }
              />
            </React.Fragment>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {m.queue_member_multi_select_no_user_found_try_another()}
        </ComboboxEmpty>
        {!isLoading && (
          <React.Fragment>
            <ComboboxList>
              {(user: UserRef): React.ReactNode => (
                <ComboboxItem
                  key={user._id}
                  value={user}
                >
                  <div className="flex flex-1 flex-col">
                    <span className="font-medium">{user.name}</span>
                    <span className="text-muted-foreground text-sm">
                      {user.email}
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
        {isLoading && (
          <div className="p-3">
            <Skeleton className="h-6 w-full" />
          </div>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
