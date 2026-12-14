import type * as React from 'react'

import { UserMultiSelect } from '#/components/common/selectors'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
} from '#/components/ui/item'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useUsersById } from '#/hooks/use-users-by-id'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { TABLE_PROFILE } from '#/lib/entity'
import { TABLE_PROFILE_MAPPER } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserLookupResponse,
  TableMember,
} from '@lowcodejs/shared'

const EMPTY_KNOWN: ReadonlyMap<string, AdministratorUserLookupResponse> =
  new Map()

// Roles assignable to a guest (OWNER is controlled by the owner change).
const GUEST_PROFILES = [
  TABLE_PROFILE.ADMIN,
  TABLE_PROFILE.EDITOR,
  TABLE_PROFILE.CONTRIBUTOR,
  TABLE_PROFILE.VIEWER,
] as const

type FieldTableMembersProps = {
  readonly label: string
  readonly disabled?: boolean
  /**
   * Locks only the role: whoever is neither owner nor privileged still invites, but the
   * backend saves the new guest as VIEWER and ignores the role change.
   */
  readonly profileLocked?: boolean
}

export function FieldTableMembers({
  label,
  disabled,
  profileLocked = false,
}: FieldTableMembersProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<Array<TableMember>>('FieldTableMembers')
  const members = field.value ?? []

  const userIds = members.map((member) => member.user)

  // Each guest by id: `members[].user` is just the id, and the first page of
  // active users that labeled before left the raw ObjectId for whoever
  // was outside it. Through `lookup` (name only), like `UserMultiSelect`
  // right below.
  const usersById = useUsersById(userIds, EMPTY_KNOWN)

  function handleUsersChange(ids: Array<string>): void {
    const byId = new Map(members.map((member) => [member.user, member]))
    const next: Array<TableMember> = ids.map((id) => {
      const existing = byId.get(id)
      if (existing) return existing
      return { user: id, profile: TABLE_PROFILE.VIEWER }
    })
    field.onChange(next)
  }

  const profileItems = GUEST_PROFILES.map((profile) => ({
    value: profile,
    label: TABLE_PROFILE_MAPPER[profile]?.() ?? profile,
  }))

  function handleProfileChange(userId: string, profileValue: string): void {
    const profile = GUEST_PROFILES.find((option) => option === profileValue)
    if (!profile) return
    const next = members.map((member) => {
      if (member.user !== userId) return member
      return { ...member, profile }
    })
    field.onChange(next)
  }

  return (
    <Field
      data-slot="field-table-members"
      data-testid="field-table-members"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <FieldDescription>
        {m.kit_field_table_members_guests_have_access_table_according()}
      </FieldDescription>
      <UserMultiSelect
        id={field.name}
        disabled={disabled}
        value={userIds}
        onValueChange={handleUsersChange}
        placeholder={m.kit_field_table_members_add_guests()}
      />
      {members.length > 0 && (
        <ItemGroup className="mt-2">
          {members.map((member) => {
            const name = usersById.get(member.user)?.name ?? member.user
            return (
              <Item
                key={member.user}
                role="listitem"
                variant="outline"
                size="xs"
              >
                <ItemContent className="min-w-0">
                  <ItemTitle className="font-normal">{name}</ItemTitle>
                </ItemContent>
                <ItemActions>
                  <Select
                    items={profileItems}
                    value={member.profile}
                    onValueChange={(profile) =>
                      handleProfileChange(member.user, profile)
                    }
                    disabled={disabled || profileLocked}
                  >
                    <SelectTrigger
                      className="w-44"
                      aria-label={m.kit_field_table_members_profile({ name })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent />
                  </Select>
                </ItemActions>
              </Item>
            )
          })}
        </ItemGroup>
      )}
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
