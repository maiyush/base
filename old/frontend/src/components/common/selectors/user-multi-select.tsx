import * as React from 'react'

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
import { Spinner } from '#/components/ui/spinner'
import { useUserLookupReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-lookup-read-paginated-infinite'
import { useUserReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-read-paginated-infinite'
import { usePagedCache, useUsersById } from '#/hooks/use-users-by-id'
import type { UsersByIdSource } from '#/hooks/use-users-by-id'
import { mergeById } from '#/lib/by-id'
import { withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { USER_STATUS } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserLookupResponse } from '@lowcodejs/shared'

type UserMultiSelectProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: Array<string>
  readonly onValueChange?: (value: Array<string>) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  /**
   * Lists accounts of the whole **installation**, not only members of the current
   * workspace. Only the member invite needs this; it is what brings people from
   * outside into the workspace.
   */
  readonly installationScope?: boolean
}

/**
 * Enter na busca sem item destacado: o Base UI deixa o form enviar
 * (`ComboboxInput`, "Allow form submission when no item is highlighted"), e
 * o form da tabela salvava no meio da escolha de Convidados (auditoria
 * 2026-10-26). O `preventDefault` so corta o submit nativo; a selecao do item
 * destacado segue com o handler do Base UI, que nao olha `defaultPrevented`.
 */
function preventFormSubmitOnEnter(
  event: React.KeyboardEvent<HTMLInputElement>,
): void {
  if (event.key === 'Enter') event.preventDefault()
}

export function UserMultiSelect({
  id,
  value = [],
  onValueChange,
  placeholder = m.kit_user_multi_select_select_administrators(),
  className,
  disabled = false,
  installationScope = false,
}: UserMultiSelectProps): React.JSX.Element {
  const [search, setSearch] = React.useState('')
  const anchorRef = useComboboxAnchor()

  // Two sources, one enabled at a time. Outside the member invite the picker reads
  // `/users/lookup` (session only, workspace members); the invite needs the
  // whole installation and uses `/users/paginated`, which requires MANAGE_USERS;
  // it is an admin screen. See VIEW-FORUM-01a in `queries/user.ts`.
  const lookupQuery = useUserLookupReadPaginatedInfinite(
    {
      perPage: 10,
      search: search || undefined,
    },
    { enabled: !installationScope },
  )
  const installationQuery = useUserReadPaginatedInfinite(
    {
      perPage: 10,
      search: search || undefined,
      status: USER_STATUS.ACTIVE,
    },
    { installationScope, enabled: installationScope },
  )

  let usersQuery: typeof lookupQuery = lookupQuery
  if (installationScope) usersQuery = installationQuery
  const { data, status, hasNextPage, fetchNextPage, isFetchingNextPage } =
    usersQuery

  const {
    rows: users,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  // A selected one that no loaded page knows (the table owner, an invitee
  // after "M") is fetched by id; without this the chip showed the ObjectId.
  // It is the `knownUsers` of the Combobox docs.
  let source: UsersByIdSource = 'lookup'
  if (installationScope) source = 'admin'
  const fetchedById = useUsersById(value, selectedCache, source)

  // Each chosen id becomes the known user; with none, the id itself is the name.

  const selectedUsers: Array<AdministratorUserLookupResponse> = value.map(
    (userId) => {
      const cached = selectedCache.get(userId) ?? fetchedById.get(userId)
      if (cached) return cached
      const fromList = users.find((user) => user._id === userId)
      if (fromList) return fromList
      return { _id: userId, name: userId }
    },
  )

  const cachedUsers = users.map((user) => selectedCache.get(user._id) ?? user)
  const items = withSelectedItems(cachedUsers, selectedUsers)

  const handleMultipleChange = (
    selected: Array<AdministratorUserLookupResponse>,
  ): void => {
    if (selected.length > 0) {
      setSelectedCache((prev) => mergeById(prev, selected))
    }
    onValueChange?.(selected.map((user) => user._id))
    if (selected.length > value.length && search.trim().length > 0) {
      setSearch('')
    }
  }

  return (
    <Combobox
      data-slot="user-multi-select"
      data-testid="user-multi-select"
      items={items}
      multiple
      value={selectedUsers}
      onValueChange={handleMultipleChange}
      inputValue={search}
      onInputValueChange={setSearch}
      filter={null}
      itemToStringValue={(user: AdministratorUserLookupResponse) => user._id}
      itemToStringLabel={(user: AdministratorUserLookupResponse) => user.name}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        className={className}
      >
        <ComboboxValue>
          {(
            selectedValue: Array<AdministratorUserLookupResponse>,
          ): React.ReactNode => {
            let chipsPlaceholder = placeholder
            if (selectedValue.length > 0) {
              chipsPlaceholder = ''
            }
            return (
              <React.Fragment>
                {selectedValue.map((user) => (
                  <ComboboxChip
                    key={user._id}
                    aria-label={user.name}
                  >
                    {user.name}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={id}
                  placeholder={chipsPlaceholder}
                  onKeyDown={preventFormSubmitOnEnter}
                />
              </React.Fragment>
            )
          }}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {m.kit_user_multi_select_no_user_found_try_another()}
        </ComboboxEmpty>
        {status === 'pending' && (
          <div className="flex justify-center p-3">
            <Spinner />
          </div>
        )}
        {status !== 'pending' && (
          <React.Fragment>
            <ComboboxList>
              {(user: AdministratorUserLookupResponse): React.ReactNode => (
                <ComboboxItem
                  key={user._id}
                  value={user}
                >
                  <div className="flex flex-1 flex-col">
                    <span className="font-medium">{user.name}</span>
                    {user.email && (
                      <span className="text-muted-foreground text-sm">
                        {user.email}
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
