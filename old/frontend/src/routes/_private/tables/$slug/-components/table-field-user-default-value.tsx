import * as React from 'react'

import { ComboboxInputSpinner } from '#/components/common/dynamic-field/relationship-combobox-parts'
import { UserLookupOptions } from '#/components/common/dynamic-field/table-row-user-field'
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
} from '#/components/ui/combobox'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { useUserLookupReadPaginatedInfinite } from '#/hooks/tanstack-query/use-user-lookup-read-paginated-infinite'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useUsersById } from '#/hooks/use-users-by-id'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserLookupResponse } from '@lowcodejs/shared'

type TableFieldUserDefaultValueProps = {
  readonly label?: string
  readonly disabled?: boolean
}

export function TableFieldUserDefaultValue({
  label = m.kit_table_field_user_default_value_default_value(),
  disabled,
}: TableFieldUserDefaultValueProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'TableFieldUserDefaultValue',
  )

  const value = field.value ?? ''

  const [searchQuery, setSearchQuery] = React.useState('')
  const debouncedQuery = useDebouncedValue(searchQuery, 300)

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    // `/users/lookup`, like the other user selectors (VIEW-FORUM-01a):
    // it only needs `_id` and name, and the route already returns only active ones.
    useUserLookupReadPaginatedInfinite({
      perPage: 10,
      search: debouncedQuery || undefined,
    })

  const users = data?.pages.flatMap((page) => page.data) ?? []

  const knownById = new Map(users.map((user) => [user._id, user]))
  // The saved default may be outside the first page: without fetching by id the
  // field opened empty as if there were no default.
  const fetchedById = useUsersById([value], knownById)

  function computeSelectedUser(): AdministratorUserLookupResponse | null {
    if (!value) return null
    return knownById.get(value) ?? fetchedById.get(value) ?? null
  }
  const selectedUser = computeSelectedUser()

  // The selected one must be in `items` to have a label (Combobox docs).
  function computeItems(): Array<AdministratorUserLookupResponse> {
    if (!selectedUser || knownById.has(selectedUser._id)) return users
    return [...users, selectedUser]
  }
  const items = computeItems()

  const handleValueChange = (
    newValue: AdministratorUserLookupResponse | null,
  ): void => {
    field.onChange(newValue?._id ?? '')
    field.onBlur()
  }

  return (
    <Field
      data-slot="table-field-user-default-value"
      data-testid="table-field-user-default-value"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <div
        className="relative"
        data-testid="table-field-user-default-value-combobox"
      >
        <Combobox
          items={items}
          // The search is on the server: the local filter hid what the API brought.
          filter={null}
          value={selectedUser}
          onValueChange={handleValueChange}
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
            id={field.name}
            placeholder={
              selectedUser?.name ??
              m.fields_table_field_user_default_value_no_default_value()
            }
            showClear={!!value}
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
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
