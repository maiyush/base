import * as React from 'react'

import {
  ComboboxLoadMore,
  ComboboxPending,
  HiddenChipsCount,
} from '#/components/common/option-combobox'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Field, FieldError } from '#/components/ui/field'
import { useUserLookupReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-lookup-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { usePagedCache } from '#/hooks/use-users-by-id'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { mergeById } from '#/lib/by-id'
import { splitVisibleChips, withSelectedItems } from '#/lib/combobox-search'
import { detached } from '#/lib/detached'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserLookupResponse,
  WorkspaceFieldShowResponse as FieldRecord,
  Merge,
} from '@lowcodejs/shared'

import { ComboboxInputSpinner } from './relationship-combobox-parts'
import { TableRowFieldLabel } from './table-row-field-label'

type TableRowUserFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

type UserOption = {
  readonly value: string
  readonly label: string
}

/**
 * The core of the `/users/lookup` users list inside `ComboboxContent`:
 * empty, loading, name and e-mail, and the "load more". The same on the record user
 * selectors and on the field default value.
 */
export function UserLookupOptions({
  isLoading,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  pending = <ComboboxPending />,
}: Merge<
  React.ComponentProps<typeof ComboboxLoadMore>,
  {
    readonly isLoading: boolean
    /** The loading state; the forum mention selector shows a skeleton. */
    readonly pending?: React.ReactNode
  }
>): React.JSX.Element {
  return (
    <React.Fragment>
      <ComboboxEmpty>
        {m.rows_table_row_user_field_no_user_found_try_another()}
      </ComboboxEmpty>
      {isLoading && pending}
      {!isLoading && (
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
            onLoadMore={onLoadMore}
          />
        </React.Fragment>
      )}
    </React.Fragment>
  )
}

// Stable empty: a new `[]` per render would make the effect and the `useMemo` that
// read `fieldValue` run on every render with the field empty.
const NO_USERS: ReadonlyArray<UserOption> = []

export function TableRowUserField({
  field,
  disabled,
}: TableRowUserFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<Array<UserOption>>('TableRowUserField')
  const fieldValue = KitFieldValue.options(formField.value, NO_USERS)
  const isMultiple = field.multiple
  const anchorRef = useComboboxAnchor()

  const [searchQuery, setSearchQuery] = React.useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 300)

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    // `/users/lookup`: filling the USER field does not require MANAGE_USERS
    // (VIEW-FORUM-01a). The route already returns only the workspace active ones.
    useUserLookupReadPaginatedInfinite({
      perPage: 10,
      search: debouncedQuery || undefined,
    })

  const {
    rows: users,
    cache: selectedCache,
    setCache: setSelectedCache,
  } = usePagedCache(data?.pages)

  React.useEffect(() => {
    if (!fieldValue.length) return
    setSelectedCache((prev) => {
      const next = new Map(prev)
      fieldValue.forEach((opt) => {
        if (next.has(opt.value)) return
        next.set(opt.value, { _id: opt.value, name: opt.label })
      })
      return next
    })
  }, [fieldValue, setSelectedCache])

  const selectedUsers: Array<AdministratorUserLookupResponse> = fieldValue.map(
    (opt) => {
      return (
        selectedCache.get(opt.value) ??
        users.find((user) => user._id === opt.value) ?? {
          _id: opt.value,
          name: opt.label,
        }
      )
    },
  )

  const cachedUsers = users.map((user) => selectedCache.get(user._id) ?? user)
  const items = withSelectedItems(cachedUsers, selectedUsers)

  const handleMultipleChange = (
    userList: Array<AdministratorUserLookupResponse>,
  ): void => {
    if (userList.length > 0) {
      setSelectedCache((prev) => mergeById(prev, userList))
    }

    const newValues: Array<UserOption> = userList.map((user) => ({
      value: user._id,
      label: user.name,
    }))
    formField.onChange(newValues)

    if (userList.length > fieldValue.length && searchQuery.trim().length > 0) {
      setSearchQuery('')
    }
  }

  const handleSingleChange = (
    newValue: AdministratorUserLookupResponse | null,
  ): void => {
    if (!newValue) {
      formField.onChange([])
      return
    }

    setSelectedCache((prev) => mergeById(prev, [newValue]))
    formField.onChange([{ value: newValue._id, label: newValue.name }])
  }

  if (isMultiple) {
    return (
      <Field
        data-slot="table-row-user-field"
        data-testid="table-row-user-select"
        data-invalid={isInvalid}
      >
        <TableRowFieldLabel
          field={field}
          htmlFor={formField.name}
        />
        <div className="relative">
          <Combobox
            items={items}
            filter={null}
            multiple
            value={selectedUsers}
            onValueChange={handleMultipleChange}
            inputValue={searchQuery}
            onInputValueChange={setSearchQuery}
            itemToStringValue={(user: AdministratorUserLookupResponse) =>
              user._id
            }
            itemToStringLabel={(user: AdministratorUserLookupResponse) =>
              user.name
            }
            disabled={disabled}
          >
            <ComboboxChips ref={anchorRef}>
              <ComboboxValue>
                {(
                  selectedValues: Array<AdministratorUserLookupResponse>,
                ): React.ReactNode => {
                  let chipsPlaceholder: string =
                    m.rows_field_select_placeholder({
                      field: resolveFieldLabel(field, 'form').toLowerCase(),
                    })
                  if (selectedValues.length > 0) {
                    chipsPlaceholder = ''
                  }
                  const { visible, hiddenCount } = splitVisibleChips(
                    selectedValues,
                    field.visibleChipsLimit,
                  )
                  return (
                    <React.Fragment>
                      {visible.map((user) => (
                        <ComboboxChip
                          key={user._id}
                          aria-label={user.name}
                        >
                          {user.name}
                        </ComboboxChip>
                      ))}
                      <HiddenChipsCount count={hiddenCount} />
                      <ComboboxChipsInput
                        id={formField.name}
                        aria-required={field.required || undefined}
                        placeholder={chipsPlaceholder}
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
              />
            </ComboboxContent>
          </Combobox>
          {isLoading && <ComboboxInputSpinner />}
        </div>
        {isInvalid && (
          <FieldError
            id={errorId}
            errors={errors}
          />
        )}
      </Field>
    )
  }

  return (
    <Field
      data-slot="table-row-user-field"
      data-testid="table-row-user-select"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <div className="relative">
        <Combobox
          items={items}
          filter={null}
          value={selectedUsers[0] ?? null}
          onValueChange={handleSingleChange}
          inputValue={searchQuery}
          onInputValueChange={setSearchQuery}
          itemToStringValue={(user: AdministratorUserLookupResponse) =>
            user._id
          }
          itemToStringLabel={(user: AdministratorUserLookupResponse) =>
            user.name
          }
          disabled={disabled}
        >
          <ComboboxInput
            id={formField.name}
            aria-required={field.required || undefined}
            placeholder={
              fieldValue[0]?.label ||
              m.rows_field_select_placeholder({
                field: resolveFieldLabel(field, 'form').toLowerCase(),
              })
            }
            showClear={fieldValue.length > 0}
          />
          <ComboboxContent>
            <UserLookupOptions
              isLoading={isLoading}
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              onLoadMore={detached(() => fetchNextPage())}
            />
          </ComboboxContent>
        </Combobox>
        {isLoading && <ComboboxInputSpinner />}
      </div>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
