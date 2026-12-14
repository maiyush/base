import { CategoryTree } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  TABLE_TYPE,
  FieldInput,
  FieldPresets,
} from '@lowcodejs/shared'
import type {
  FieldDefaultInput,
  FieldGroupRef,
  FieldPermissions,
  FieldGroupRefInput,
  TableType,
  Category,
  CategoryPermissions,
  Dropdown,
  Field as FieldRecord,
  FieldTrashedConfig,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  FieldCategoryAddError,
  FieldCategoryCopyError,
  FieldCategoryEditError,
  FieldCategoryPermissionsError,
  FieldCategoryRemoveError,
  FieldCustomOptionError,
  FieldGroupPlacementError,
  FieldLockedError,
  FieldNativeError,
  FieldOptionAddError,
  FieldPurgeError,
  FieldRelationshipTargetError,
  FieldRestoreError,
  FieldSlugError,
  FieldTrashError,
} from './field.errors'

export type FieldType = ValueOf<typeof FIELD_TYPE>

/** The rename and/or move of a category node (`Field.editCategory`). */
export type FieldCategoryChange = {
  readonly label?: string
  readonly parentId?: string | null
  readonly index?: number
}

/** How a pasted copy gets its ids and, when the label is taken, its label. */
export type FieldCategoryCopyNaming = {
  readonly id: () => string
  readonly label: (original: string, attempt: number) => string
}

/** A sibling as the slug rules read it. */
export type FieldSlugHolder = {
  readonly _id?: string
  readonly slug: string
  readonly trashed?: boolean
}

/**
 * The field as a read brings it: the stored configuration is flat (no
 * reference to load), so the props are the response shape itself, and
 * `snapshot()` is what the routes answer.
 */
export type FieldProps = FieldRecord

export type { FieldGroupRef, FieldGroupRefInput } from '@lowcodejs/shared'

/** What the edit of a native field writes (visibility, widths, help). */
export type FieldNativeEdit = {
  /** A native field never goes to the trash, not even by the edit. */
  readonly trashed?: boolean | null
  readonly showInFilter?: boolean
  readonly permissions?: FieldRecord['permissions']
  readonly widthInForm?: number | null
  readonly widthInList?: number | null
  readonly widthInDetail?: number | null
  readonly tip?: string | null
  /** Label by context; absent does not erase the stored one. */
  readonly label?: Partial<
    Record<keyof NonNullable<FieldRecord['label']>, string | null>
  > | null
}

/** The parent list flags only a field of a group writes. */
export type FieldParentListEdit = {
  readonly showInParentList?: boolean
  readonly visibleInParentList?: boolean
}

/** What `authorizeEdit` compares between the body and the stored field. */
export type FieldLockedEdit = {
  readonly name: string
  readonly type: string
  readonly trashed?: boolean | null
  readonly trashedAt?: Date | null
  readonly required: boolean
  readonly multiple: boolean
  readonly format?: string | null
  readonly defaultValue?: string | string[] | null
  readonly locked?: boolean
  /** Present only through the real route; without it `slug` is the table's. */
  readonly tableSlug?: string
  readonly slug?: string
  readonly dropdown?: ReadonlyArray<{ readonly id: string }> | null
  readonly category?: ReadonlyArray<{ readonly id: string }> | null
  readonly relationship?: { table?: { _id?: string | null } | null } | null
  readonly group?: FieldGroupRefInput
}

/** Which keys of the locked comparison the route holds (a group field holds neither). */
export type FieldLockedScope = {
  readonly compareSlug: boolean
  readonly compareGroup: boolean
}

/**
 * The edit of a field that is not native. `config` is the configuration as
 * the route validated it, written key by key as sent; the rest is what the
 * field decides over it: the default in the shape the type stores, the slug,
 * the group reference and, when the edit trashes the field, what the trash
 * turns off.
 */
export type FieldEdit = {
  readonly config: Readonly<Record<string, unknown>>
  readonly type: string
  readonly slug: string
  readonly defaultValue?: string | string[] | null
  readonly group?: FieldGroupRefInput
  readonly trashed?: boolean | null
}

/** The materialization parameters that come from the field configuration. */
export type FieldMaterializeInput = {
  readonly onDelete: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  readonly mirrorMultiple: boolean
  readonly mirrorVisible: boolean
  readonly mirrorLabel?: string
}

/** The relationship config as an edit sends it. */
export type FieldRelationshipEdit = {
  readonly relationshipId?: string | null
  readonly side?: string | null
  readonly [key: string]: unknown
}

/**
 * Invariant of the single level: which types a field OF A GROUP may have.
 *
 * A group is an embedded composition and takes only simple fields: another
 * FIELD_GROUP would nest (§2), RELATIONSHIP is always top level, and
 * REACTION/EVALUATION have their own endpoint.
 *
 * Total over `FIELD_TYPE`: a new type in the enum breaks the compilation
 * here instead of entering a group silently. The natives stay `true` because
 * that is what the deny-list before did; closing them is a decision apart.
 */
const ALLOWED_IN_GROUP = {
  [FIELD_TYPE.TEXT_SHORT]: true,
  [FIELD_TYPE.TEXT_LONG]: true,
  [FIELD_TYPE.DATE]: true,
  [FIELD_TYPE.DROPDOWN]: true,
  [FIELD_TYPE.CATEGORY]: true,
  [FIELD_TYPE.FILE]: true,
  [FIELD_TYPE.USER]: true,
  [FIELD_TYPE.USER_GROUP]: true,
  [FIELD_TYPE.HTML_CONTENT]: true,

  [FIELD_TYPE.FIELD_GROUP]: false,
  [FIELD_TYPE.RELATIONSHIP]: false,
  [FIELD_TYPE.REACTION]: false,
  [FIELD_TYPE.EVALUATION]: false,

  [FIELD_TYPE.IDENTIFIER]: true,
  [FIELD_TYPE.CREATOR]: true,
  [FIELD_TYPE.UPDATER]: true,
  [FIELD_TYPE.CREATED_AT]: true,
  [FIELD_TYPE.UPDATED_AT]: true,
  [FIELD_TYPE.TRASHED_AT]: true,
  [FIELD_TYPE.STATUS]: true,
} as const satisfies Record<FieldType, boolean>

/** Types that store `defaultValue` as `string[]`. */
const ARRAY_DEFAULT_TYPES: ReadonlySet<string> = new Set<FieldType>([
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.RELATIONSHIP,
])

/** Types that store `defaultValue` as a string. */
const STRING_DEFAULT_TYPES: ReadonlySet<string> = new Set<FieldType>([
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
])

/**
 * A field of a low-code table: the definition of a column (name, type,
 * format, options, visibility), not the values of the rows. The rules that
 * protect the definition live here: a native field never leaves the table, a
 * locked one keeps its configuration, the trash turns visibility off and
 * gives it back, the options and categories keep their labels unique.
 * Persistence is the `FieldRepository`; checking the stored rows against a new
 * shape is the `FieldDataCheckContract`'s.
 *
 * There is no `create`: every path that opens a field (route, clone, import,
 * template, relationship mirror) hands the opening to `FieldRepository.open`,
 * services included, and a service does not import the domain
 * (`architecture.md` §2). The opening rules are the statics below.
 */
/** Keys that are not a field name, whatever the table. */
const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
  '_id',
])

export class Field {
  /** What the transitions wrote since the read, for the repository to store. */
  private readonly written: Record<string, unknown> = {}

  private constructor(private readonly props: FieldProps) {}

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: FieldProps): Field {
    return new Field({ ...props })
  }

  // ── Opening rules ─────────────────────────────────────────

  /** May a field of this type live inside a FIELD_GROUP? */
  static allowedInGroup(type: FieldType): boolean {
    return ALLOWED_IN_GROUP[type]
  }

  /**
   * The slug becomes a key of the row document and of an object the runtime
   * indexes by it: names that reach the prototype or the storage's own are
   * refused (`backend.md` §5.7 items 1 and 2).
   */
  private static isReservedSlug(slug: string): boolean {
    return (
      RESERVED_SLUGS.has(slug) || slug.startsWith('$') || slug.includes('.')
    )
  }

  /**
   * A new field claims its slug among the siblings (the table's fields or the
   * group's). A trashed sibling still holds it: it stays in the `_schema` and
   * comes back on restore, so writing the new one would collide there.
   */
  static claimSlug(
    slug: string,
    siblings: ReadonlyArray<FieldSlugHolder> | null | undefined,
  ): Either<FieldSlugError, string> {
    if (Field.isReservedSlug(slug)) return left({ code: 'FIELD_SLUG_RESERVED' })
    const holder = siblings?.find((sibling) => sibling.slug === slug)
    if (holder?.trashed) return left({ code: 'FIELD_SLUG_IN_TRASH' })
    if (holder) return left({ code: 'FIELD_SLUG_TAKEN' })
    return right(slug)
  }

  /**
   * An edited field keeps or takes a slug no other sibling holds, active or
   * trashed (the trashed one still owns its key in the `_schema`, like on
   * `claimSlug`); the field itself (`selfId`) does not count.
   */
  static renameSlug(
    slug: string,
    siblings: ReadonlyArray<FieldSlugHolder> | null | undefined,
    selfId: string,
  ): Either<FieldSlugError, string> {
    const others = siblings?.filter((sibling) => sibling._id !== selfId)
    return Field.claimSlug(slug, others)
  }

  /**
   * No relationship of relationship: a RELATIONSHIP field never points at a
   * table that is only the structure of a FIELD_GROUP.
   */
  static acceptRelationshipTarget(
    targetType: TableType,
  ): Either<FieldRelationshipTargetError, TableType> {
    if (targetType === TABLE_TYPE.FIELD_GROUP)
      return left({ code: 'RELATIONSHIP_NESTED' })
    return right(targetType)
  }

  /**
   * RELATIONSHIP is always top level (§2): an embedded composition is not an
   * association between tables, so a relationship field never takes a group.
   */
  static acceptGroupPlacement(
    type: FieldType,
    group: FieldGroupRefInput,
  ): Either<FieldGroupPlacementError, FieldType> {
    if (type === FIELD_TYPE.RELATIONSHIP && group)
      return left({ code: 'RELATIONSHIP_IN_FIELD_GROUP' })
    return right(type)
  }

  /** Is a label repeated (compared without case nor surrounding space)? */
  static hasDuplicateLabels(
    options: ReadonlyArray<{ readonly label: string }> | null | undefined,
  ): boolean {
    if (!options || options.length === 0) return false

    const seen = new Set<string>()
    for (const option of options) {
      const label = option.label.trim().toLowerCase()
      if (seen.has(label)) return true
      seen.add(label)
    }
    return false
  }

  /**
   * `defaultValue` in the shape the type stores: a string for
   * TEXT_SHORT/TEXT_LONG/DATE, `string[]` for the multiple choice ones,
   * `null` for the rest.
   */
  static storedDefault(
    type: string,
    defaultValue: FieldDefaultInput,
  ): string | string[] | null {
    if (ARRAY_DEFAULT_TYPES.has(type))
      return FieldInput.defaultList(defaultValue)
    if (STRING_DEFAULT_TYPES.has(type))
      return FieldInput.defaultText(defaultValue)
    return null
  }

  /**
   * Visibility a new field is born with. Left out of the body (API, MCP,
   * assistant), the field is PUBLIC in list, form and detail, the same default
   * as schema-import, table import and templates. Stored as `null`, the screen
   * hid it everywhere.
   */
  static openingPermissions(
    permissions: FieldPermissions | null | undefined,
  ): FieldPermissions {
    if (permissions) return permissions
    return FieldPresets.permissions(true, true, true)
  }

  /** The group of the body (a loose slug or the object) as stored. */
  static groupRef(group: FieldGroupRefInput): FieldGroupRef | null {
    return FieldInput.groupRef(group)
  }

  // ── Trash ─────────────────────────────────────────────────

  /**
   * Off the three views and the filter, and not required: what the trash
   * turns off is kept, for the restore to give back.
   */
  sendToTrash(at: Date): Either<FieldTrashError, Field> {
    if (this.props.native) return left({ code: 'FIELD_NATIVE' })
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })
    if (this.props.trashed) return left({ code: 'FIELD_ALREADY_TRASHED' })

    this.write({
      permissions: FieldPresets.permissions(false, false, false),
      showInFilter: false,
      required: false,
      trashed: true,
      trashedAt: at,
      trashedConfig: this.trashedConfig(),
    })
    return right(this)
  }

  /**
   * Back with what the trash kept. A field trashed before the snapshot
   * existed has nothing to give back: it returns visible in the three
   * contexts, as it always did.
   */
  restoreFromTrash(): Either<FieldRestoreError, Field> {
    if (!this.props.trashed) return left({ code: 'FIELD_NOT_TRASHED' })

    const saved = this.props.trashedConfig
    let permissions = FieldPresets.permissions(true, true, true)
    let showInFilter = true
    let required = false
    if (saved) {
      if (saved.permissions) permissions = saved.permissions
      showInFilter = saved.showInFilter
      required = saved.required
    }

    this.write({
      permissions,
      showInFilter,
      required,
      trashed: false,
      trashedAt: null,
      trashedConfig: null,
    })
    return right(this)
  }

  /** Only from the trash, and never a native or locked field. */
  ensurePurgeable(): Either<FieldPurgeError, Field> {
    if (!this.props.trashed) return left({ code: 'FIELD_NOT_TRASHED' })
    if (this.props.native) return left({ code: 'FIELD_NATIVE' })
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })
    return right(this)
  }

  // ── Edit ──────────────────────────────────────────────────

  /**
   * A native field takes only visibility, widths and help; the rest of the
   * body (name, type, format...) is ignored and the stored value stays. The
   * label is written only when sent: who omits it does not erase it. The
   * only refusal is the trash, which holds for the native field too.
   */
  editNative(
    edit: FieldNativeEdit,
    parentList?: FieldParentListEdit,
  ): Either<FieldNativeError, Field> {
    if (edit.trashed) return left({ code: 'FIELD_NATIVE' })

    this.write({
      showInFilter: edit.showInFilter,
      ...parentList,
      permissions: edit.permissions,
      widthInForm: edit.widthInForm,
      widthInList: edit.widthInList,
      widthInDetail: edit.widthInDetail,
      tip: edit.tip,
      ...(edit.label !== undefined && { label: edit.label }),
    })
    return right(this)
  }

  /**
   * A locked field takes only visibility and widths. `locked` is writable: a
   * body sending `false` unlocked the field and freed trash and delete, so an
   * explicit different value counts as an attempt; an absent key means "not
   * touched". The slug is the source of truth of the row access guard
   * (`visibility.fieldSlug`), and the body slug is the field's only through
   * the real route (`tableSlug`). A group field compares neither slug nor
   * group: its context comes from the URL.
   */
  authorizeEdit(
    edit: FieldLockedEdit,
    scope: FieldLockedScope,
  ): Either<FieldLockedError, Field> {
    if (!this.props.locked) return right(this)
    if (this.acceptsLockedEdit(edit, scope)) return right(this)
    return left({ code: 'FIELD_LOCKED' })
  }

  /**
   * The relationship config as sent, bound to the definition the field
   * already has: `relationshipId` and `side` are the server's. Taken from the
   * body, they pointed the sync at any definition of the workspace.
   */
  boundRelationship(
    sent: FieldRelationshipEdit | null | undefined,
  ): FieldRelationshipEdit | null | undefined {
    if (!sent) return sent

    const { relationshipId: _relationshipId, side: _side, ...config } = sent
    const stored = this.props.relationship
    return {
      ...config,
      ...(stored?.relationshipId && { relationshipId: stored.relationshipId }),
      ...(stored?.side && { side: stored.side }),
    }
  }

  /**
   * The category tree as sent, with the folder permissions this field already
   * stores: they change only through `setCategoryPermissions` (UPDATE_TABLE),
   * never by the field PUT (UPDATE_FIELD).
   */
  boundCategory(
    sent: ReadonlyArray<Category> | null | undefined,
  ): Category[] | null | undefined {
    if (!sent) return sent
    return CategoryTree.carryPermissions(sent, this.categories())
  }

  /**
   * The materialization parameters from the stored configuration: without
   * it, `onDelete=SET_NULL` and a single, hidden mirror (1:N). `||`, not `??`,
   * so an empty string (legacy denormalized) also falls back to the default.
   */
  materializeInput(): FieldMaterializeInput {
    const config = this.props.relationship
    return {
      onDelete: config?.onDelete || RELATIONSHIP_ON_DELETE.SET_NULL,
      mirrorMultiple: Boolean(config?.mirror?.multiple),
      mirrorVisible: Boolean(config?.mirror?.visible),
      mirrorLabel: config?.mirror?.label,
    }
  }

  /**
   * Turning the eligibility on already shows the column in the parent list,
   * only on the off→on transition, so a later "hide" in Manage is not undone.
   * `undefined` = not sent = not changed.
   */
  visibleInParentListAfter(edit: FieldParentListEdit): boolean | undefined {
    if (edit.showInParentList && !this.props.showInParentList) return true
    return edit.visibleInParentList
  }

  /**
   * The configuration as sent, then the default in the shape of the type, the
   * slug and the group reference. Sending to the trash by the edit turns off
   * what the trash turns off; its date is the server's when the body has
   * none, and what it turns off is kept only on the first send — sending a
   * trashed field again would keep the turned off configuration.
   */
  edit(edit: FieldEdit, at: Date): Field {
    const wasTrashed = this.props.trashed
    const kept = this.trashedConfig()

    this.write({
      ...edit.config,
      defaultValue: Field.storedDefault(edit.type, edit.defaultValue),
      slug: edit.slug,
      group: Field.groupRef(edit.group),
    })

    if (!edit.trashed) return this

    // The date of the server clock, never the client's (`backend.md` §5.7); a
    // second send of a field already in the trash keeps the first date.
    let trashedAt = at
    if (wasTrashed && this.props.trashedAt) trashedAt = this.props.trashedAt

    this.write({
      trashed: edit.trashed,
      required: false,
      showInFilter: false,
      permissions: FieldPresets.permissions(false, false, false),
      trashedAt,
      ...(!wasTrashed && { trashedConfig: kept }),
    })
    return this
  }

  // ── Options and categories ────────────────────────────────

  /** A new node in the tree, as the last child of `parentId` (the root when `null`). */
  addCategory(
    node: Category,
    parentId: string | null,
  ): Either<FieldCategoryAddError, Field> {
    if (this.props.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'FIELD_NOT_CATEGORY' })
    // Locked holds for the tree too, as for the edit of the field.
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })

    const existing = this.categories()

    // A repeated label among siblings (without case, as the dropdown).
    if (
      Field.hasDuplicateLabels([
        ...CategoryTree.children(existing, parentId),
        node,
      ])
    )
      return left({ code: 'CATEGORY_LABEL_TAKEN' })

    let tree: Category[] = [...existing, node]
    if (parentId !== null) {
      const result = CategoryTree.insert(existing, parentId, node)
      if (!result.inserted) return left({ code: 'CATEGORY_PARENT_NOT_FOUND' })
      tree = result.tree
    }

    this.write({ category: tree })
    return right(this)
  }

  /**
   * The node and its descendants leave the tree; returns their ids. The rows
   * keep their value, and only lose the reference.
   */
  removeCategory(
    categoryId: string,
  ): Either<FieldCategoryRemoveError, string[]> {
    if (this.props.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'FIELD_NOT_CATEGORY' })

    const { tree, removedIds } = CategoryTree.remove(
      this.categories(),
      categoryId,
    )
    if (removedIds.length === 0) return left({ code: 'CATEGORY_NOT_FOUND' })

    this.write({ category: tree })
    return right(removedIds)
  }

  /**
   * Renames and/or moves a node (with its descendants). `parentId` absent
   * keeps the parent, `null` is the root; `index` absent keeps the position
   * when the parent stays, and goes last when it changes. Cut and paste and
   * the drag of a folder are this move. The rows keep the node id.
   */
  editCategory(
    categoryId: string,
    change: FieldCategoryChange,
  ): Either<FieldCategoryEditError, Field> {
    if (this.props.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'FIELD_NOT_CATEGORY' })
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })

    const existing = this.categories()
    const node = CategoryTree.find(existing, (entry) => entry.id === categoryId)
    if (!node) return left({ code: 'CATEGORY_NOT_FOUND' })

    const currentParent = CategoryTree.parentId(existing, categoryId) ?? null
    let targetParent = currentParent
    if (change.parentId !== undefined) targetParent = change.parentId

    if (targetParent !== null) {
      // Into itself or a descendant, the node would leave the tree.
      if (CategoryTree.ids([node]).includes(targetParent))
        return left({ code: 'CATEGORY_MOVE_INTO_ITSELF' })
      if (!CategoryTree.find(existing, (entry) => entry.id === targetParent))
        return left({ code: 'CATEGORY_PARENT_NOT_FOUND' })
    }

    const moved: Category = { ...node, label: change.label ?? node.label }
    const siblings = CategoryTree.children(existing, targetParent).filter(
      (entry) => entry.id !== categoryId,
    )
    if (Field.hasDuplicateLabels([...siblings, moved]))
      return left({ code: 'CATEGORY_LABEL_TAKEN' })

    let index = change.index
    if (index === undefined && targetParent === currentParent)
      index = CategoryTree.children(existing, currentParent).findIndex(
        (entry) => entry.id === categoryId,
      )

    const { tree } = CategoryTree.remove(existing, categoryId)
    this.write({
      category: CategoryTree.insertAt(tree, targetParent, moved, index).tree,
    })
    return right(this)
  }

  /**
   * A copy of the node and its descendants, with new ids, as the last child
   * of `parentId` (the root when `null`). A label taken there is renamed by
   * `copyLabel` (attempt 1, 2...) until free; returns the copy. The rows stay
   * where they are: copying a folder does not copy its items.
   */
  copyCategory(
    categoryId: string,
    parentId: string | null,
    fresh: FieldCategoryCopyNaming,
  ): Either<FieldCategoryCopyError, Category> {
    if (this.props.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'FIELD_NOT_CATEGORY' })
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })

    const existing = this.categories()
    const node = CategoryTree.find(existing, (entry) => entry.id === categoryId)
    if (!node) return left({ code: 'CATEGORY_NOT_FOUND' })
    if (
      parentId !== null &&
      !CategoryTree.find(existing, (entry) => entry.id === parentId)
    )
      return left({ code: 'CATEGORY_PARENT_NOT_FOUND' })

    const taken = new Set(
      CategoryTree.children(existing, parentId).map((entry) =>
        entry.label.trim().toLowerCase(),
      ),
    )
    let label = node.label
    for (let attempt = 1; taken.has(label.trim().toLowerCase()); attempt++)
      label = fresh.label(node.label, attempt)

    const copy = { ...CategoryTree.clone(node, fresh.id), label }
    this.write({
      category: CategoryTree.insertAt(existing, parentId, copy).tree,
    })
    return right(copy)
  }

  /**
   * Who sees and who edits the items of a folder (FILES style). An action
   * left out inherits from the parent folder; the rest of the node stays.
   */
  setCategoryPermissions(
    categoryId: string,
    permissions: CategoryPermissions,
  ): Either<FieldCategoryPermissionsError, Field> {
    if (this.props.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'FIELD_NOT_CATEGORY' })

    const existing = this.categories()
    if (!CategoryTree.find(existing, (entry) => entry.id === categoryId))
      return left({ code: 'CATEGORY_NOT_FOUND' })

    this.write({
      category: Field.withPermissions(existing, categoryId, permissions),
    })
    return right(this)
  }

  /** Who fills a record adds options only to an unlocked DROPDOWN that takes them. */
  acceptCustomOption(): Either<FieldCustomOptionError, Field> {
    if (this.props.type !== FIELD_TYPE.DROPDOWN)
      return left({ code: 'FIELD_NOT_DROPDOWN' })
    // A locked field gets no new option, not even by the row form.
    if (this.props.locked) return left({ code: 'FIELD_LOCKED' })
    if (!this.props.allowCustomDropdownOptions)
      return left({ code: 'CUSTOM_OPTIONS_DISABLED' })
    return right(this)
  }

  /** The option enters at the end, with an id and a label (without case) of its own. */
  addDropdownOption(option: Dropdown): Either<FieldOptionAddError, Field> {
    const current = this.props.dropdown ?? []
    if (current.some((item) => item.id === option.id))
      return left({ code: 'OPTION_ID_TAKEN' })
    if (Field.hasDuplicateLabels([...current, option]))
      return left({ code: 'OPTION_LABEL_TAKEN' })

    this.write({ dropdown: [...current, option] })
    return right(this)
  }

  // ── Reading ───────────────────────────────────────────────

  get id(): string {
    return this.props._id
  }

  get native(): boolean {
    return Boolean(this.props.native)
  }

  /**
   * What the transitions wrote since the read, key by key. A key written as
   * `undefined` is not there: the driver drops it (`ignoreUndefined`).
   */
  changes(): Readonly<Record<string, unknown>> {
    return { ...this.written }
  }

  snapshot(): FieldProps {
    return { ...this.props }
  }

  private write(changes: Readonly<Record<string, unknown>>): void {
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) continue
      this.written[key] = value
      Object.assign(this.props, { [key]: value })
    }
  }

  /** What the trash turns off, as the field holds it now. */
  private trashedConfig(): FieldTrashedConfig {
    return {
      permissions: this.props.permissions ?? null,
      showInFilter: this.props.showInFilter,
      required: this.props.required,
    }
  }

  /** The tree with `permissions` on the node `categoryId`. */
  private static withPermissions(
    nodes: ReadonlyArray<Category>,
    categoryId: string,
    permissions: CategoryPermissions,
  ): Category[] {
    return nodes.map((node) => {
      if (node.id === categoryId) return { ...node, permissions }
      return {
        ...node,
        children: Field.withPermissions(
          node.children ?? [],
          categoryId,
          permissions,
        ),
      }
    })
  }

  private categories(): Category[] {
    // The `category` of an old field comes out `null` from the model (`derive`), despite the type.
    return this.props.category ?? []
  }

  private acceptsLockedEdit(
    edit: FieldLockedEdit,
    scope: FieldLockedScope,
  ): boolean {
    const field = this.props
    if (edit.name !== field.name) return false
    if (edit.type !== field.type) return false
    if (edit.trashed || edit.trashedAt) return false
    if (edit.required !== field.required) return false
    if (edit.multiple !== field.multiple) return false
    if (edit.format !== field.format) return false
    if (!FieldInput.isSameDefault(edit.defaultValue, field.defaultValue))
      return false
    if (edit.locked !== undefined && edit.locked !== field.locked) return false

    if (
      scope.compareSlug &&
      edit.tableSlug &&
      edit.slug &&
      edit.slug !== field.slug
    )
      return false
    if (!this.isOptionListEqual(edit.dropdown, field.dropdown)) return false
    if (!this.isOptionListEqual(edit.category, field.category)) return false

    // relationship: by `_id`
    const sentRelationship = edit.relationship?.table?._id ?? null
    const storedRelationship = field.relationship?.table?._id ?? null
    if (sentRelationship !== storedRelationship) return false

    if (!scope.compareGroup) return true

    // group: by slug
    return FieldInput.groupSlug(edit.group) === (field.group?.slug ?? null)
  }

  /** The options by id and order: the guard rewrites the options by position. */
  private isOptionListEqual(
    sent: ReadonlyArray<{ readonly id: string }> | null | undefined,
    stored: ReadonlyArray<{ readonly id: string }> | null | undefined,
  ): boolean {
    if (sent === undefined) return true

    const next = sent ?? []
    const previous = stored ?? []
    if (next.length !== previous.length) return false

    return next.every((option, index) => option.id === previous[index]?.id)
  }
}
