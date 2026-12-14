import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type {
  UserMetadataField,
  UserMetadataFieldPermissions,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { Field } from '#domain/field/field.entity'

import type {
  UserMetadataFieldAddError,
  UserMetadataFieldEditError,
  UserMetadataFieldRemoveError,
} from './user-metadata-group.errors'

type FieldType = ValueOf<typeof FIELD_TYPE>

/**
 * Types a user metadata field may have. It is the group list narrowed
 * (`Field.allowedInGroup`): the value lives in the user document, so the types
 * that point to another aggregate (users, files, relationships, reactions) or
 * that the platform fills stay out. Total over `FIELD_TYPE`: a new type
 * breaks the compilation here instead of entering silently.
 */
const ALLOWED_IN_USER_METADATA = {
  [FIELD_TYPE.TEXT_SHORT]: true,
  [FIELD_TYPE.TEXT_LONG]: true,
  [FIELD_TYPE.DATE]: true,
  [FIELD_TYPE.DROPDOWN]: true,
  [FIELD_TYPE.CATEGORY]: true,

  [FIELD_TYPE.FILE]: false,
  [FIELD_TYPE.USER]: false,
  [FIELD_TYPE.USER_GROUP]: false,
  [FIELD_TYPE.HTML_CONTENT]: false,
  [FIELD_TYPE.FIELD_GROUP]: false,
  [FIELD_TYPE.RELATIONSHIP]: false,
  [FIELD_TYPE.REACTION]: false,
  [FIELD_TYPE.EVALUATION]: false,

  [FIELD_TYPE.IDENTIFIER]: false,
  [FIELD_TYPE.CREATOR]: false,
  [FIELD_TYPE.UPDATER]: false,
  [FIELD_TYPE.CREATED_AT]: false,
  [FIELD_TYPE.UPDATED_AT]: false,
  [FIELD_TYPE.TRASHED_AT]: false,
  [FIELD_TYPE.STATUS]: false,
} as const satisfies Record<FieldType, boolean>

/**
 * Configurable rules that count rows of a table. A metadata field lives in the
 * user document, with no table to count in, so these stay out (TASKS 12.10).
 */
const NEEDS_A_TABLE: ReadonlySet<ValueOf<typeof FIELD_VALIDATION>> = new Set([
  FIELD_VALIDATION.IS_UNIQUE,
  FIELD_VALIDATION.ARE_UNIQUE_VALUES,
])

export type UserMetadataGroupProps = {
  readonly id: string
  slug: string
  name: string
  description: string | null
  order: number
  active: boolean
  fields: UserMetadataField[]
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new group is born with; it starts with no fields. */
export type UserMetadataGroupCreateInput = {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly order: number
  readonly description?: string | null
  readonly active?: boolean
}

/** What a field is born with; the rest takes the defaults. */
export type UserMetadataFieldInput = {
  readonly slug: string
  readonly name: string
  readonly type: FieldType
  readonly required?: boolean
  readonly multiple?: boolean
  readonly format?: UserMetadataField['format']
  readonly validations?: UserMetadataField['validations']
  readonly dropdown?: UserMetadataField['dropdown']
  readonly category?: UserMetadataField['category']
  readonly widthInForm?: number
  readonly permissions?: Partial<UserMetadataFieldPermissions>
}

/** What an edit of a field replaces as it comes; slug and type are fixed. */
export type UserMetadataFieldEdit = {
  readonly name?: string
  readonly required?: boolean
  readonly multiple?: boolean
  readonly format?: UserMetadataField['format']
  readonly validations?: UserMetadataField['validations']
  readonly dropdown?: UserMetadataField['dropdown']
  readonly category?: UserMetadataField['category']
  readonly widthInForm?: number
  readonly permissions?: Partial<UserMetadataFieldPermissions>
  /** The new position among the fields of the group. */
  readonly position?: number
}

/** A group of fields that extends the user of the installation. */
export class UserMetadataGroup {
  private constructor(private readonly props: UserMetadataGroupProps) {}

  static create(input: UserMetadataGroupCreateInput): UserMetadataGroup {
    return new UserMetadataGroup({
      id: input.id,
      slug: input.slug,
      name: input.name,
      description: input.description ?? null,
      order: input.order,
      active: input.active ?? true,
      fields: [],
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: UserMetadataGroupProps): UserMetadataGroup {
    return new UserMetadataGroup({ ...props, fields: [...props.fields] })
  }

  /** May a field of this type live in a metadata group? */
  static allowsType(type: FieldType): boolean {
    return Field.allowedInGroup(type) && ALLOWED_IN_USER_METADATA[type]
  }

  private static rulesAreAllowed(
    validations: UserMetadataField['validations'],
  ): boolean {
    return !validations.some((validation) => NEEDS_A_TABLE.has(validation.rule))
  }

  /**
   * A dropdown needs options and a category needs a tree; both with distinct
   * labels. The other types carry neither.
   */
  private static optionsAreValid(
    type: FieldType,
    dropdown: UserMetadataField['dropdown'],
    category: UserMetadataField['category'],
  ): boolean {
    if (type === FIELD_TYPE.DROPDOWN)
      return dropdown.length > 0 && !Field.hasDuplicateLabels(dropdown)
    if (type === FIELD_TYPE.CATEGORY)
      return category.length > 0 && !Field.hasDuplicateLabels(category)
    return true
  }

  /** The slug of the group is the key of its values: it never changes. */
  rename(name: string, description: string | null): void {
    this.props.name = name
    this.props.description = description
  }

  activate(active: boolean): void {
    this.props.active = active
  }

  placeAt(order: number): void {
    this.props.order = order
  }

  sendToTrash(at: Date): void {
    this.props.trashed = true
    this.props.trashedAt = at
  }

  addField(
    input: UserMetadataFieldInput,
  ): Either<UserMetadataFieldAddError, UserMetadataGroup> {
    if (!UserMetadataGroup.allowsType(input.type))
      return left({ code: 'USER_METADATA_FIELD_TYPE_NOT_ALLOWED' })
    if (this.props.fields.some((field) => field.slug === input.slug))
      return left({ code: 'USER_METADATA_FIELD_SLUG_TAKEN' })

    const dropdown = input.dropdown ?? []
    const category = input.category ?? []
    const validations = input.validations ?? []
    if (!UserMetadataGroup.optionsAreValid(input.type, dropdown, category))
      return left({ code: 'USER_METADATA_FIELD_OPTIONS_INVALID' })
    if (!UserMetadataGroup.rulesAreAllowed(validations))
      return left({ code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED' })

    this.props.fields = [
      ...this.props.fields,
      {
        slug: input.slug,
        name: input.name,
        type: input.type,
        required: input.required ?? false,
        multiple: input.multiple ?? false,
        format: input.format ?? null,
        validations,
        dropdown,
        category,
        widthInForm: input.widthInForm ?? 50,
        permissions: {
          selfEdit: input.permissions?.selfEdit ?? false,
          visibleInList: input.permissions?.visibleInList ?? false,
        },
      },
    ]
    return right(this)
  }

  updateField(
    slug: string,
    edit: UserMetadataFieldEdit,
  ): Either<UserMetadataFieldEditError, UserMetadataGroup> {
    const current = this.props.fields.find((field) => field.slug === slug)
    if (!current) return left({ code: 'USER_METADATA_FIELD_NOT_FOUND' })

    const dropdown = edit.dropdown ?? current.dropdown
    const category = edit.category ?? current.category
    const validations = edit.validations ?? current.validations
    if (!UserMetadataGroup.optionsAreValid(current.type, dropdown, category))
      return left({ code: 'USER_METADATA_FIELD_OPTIONS_INVALID' })
    if (!UserMetadataGroup.rulesAreAllowed(validations))
      return left({ code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED' })

    let format = current.format
    if (edit.format !== undefined) format = edit.format

    const next: UserMetadataField = {
      ...current,
      name: edit.name ?? current.name,
      required: edit.required ?? current.required,
      multiple: edit.multiple ?? current.multiple,
      format,
      validations,
      dropdown,
      category,
      widthInForm: edit.widthInForm ?? current.widthInForm,
      permissions: {
        selfEdit: edit.permissions?.selfEdit ?? current.permissions.selfEdit,
        visibleInList:
          edit.permissions?.visibleInList ?? current.permissions.visibleInList,
      },
    }

    const fields = this.props.fields.map((field) => {
      if (field.slug === slug) return next
      return field
    })
    this.props.fields = fields
    if (edit.position !== undefined) this.moveField(slug, edit.position)
    return right(this)
  }

  removeField(
    slug: string,
  ): Either<UserMetadataFieldRemoveError, UserMetadataGroup> {
    if (!this.props.fields.some((field) => field.slug === slug))
      return left({ code: 'USER_METADATA_FIELD_NOT_FOUND' })

    this.props.fields = this.props.fields.filter((field) => field.slug !== slug)
    return right(this)
  }

  get id(): string {
    return this.props.id
  }

  get slug(): string {
    return this.props.slug
  }

  get name(): string {
    return this.props.name
  }

  get order(): number {
    return this.props.order
  }

  get fields(): ReadonlyArray<UserMetadataField> {
    return this.props.fields
  }

  snapshot(): Readonly<UserMetadataGroupProps> {
    return { ...this.props, fields: [...this.props.fields] }
  }

  /** The position is clamped to the list: out of range goes to the end. */
  private moveField(slug: string, position: number): void {
    const moving = this.props.fields.find((field) => field.slug === slug)
    if (!moving) return
    const rest = this.props.fields.filter((field) => field.slug !== slug)
    const at = Math.min(Math.max(position, 0), rest.length)
    this.props.fields = [...rest.slice(0, at), moving, ...rest.slice(at)]
  }
}
