import { FIELD_FORMATS } from '../../enums/field-format.js'
import {
  CONFIGURABLE_FIELD_TYPES,
  FIELD_TYPES,
} from '../../enums/field-type.js'
import type { FieldType } from '../../enums/field-type.js'
import { FIELD_VALIDATION } from '../../enums/field.js'
import {
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
} from '../../enums/relationship.js'
import { SORT_DIRECTION, SORT_DIRECTIONS } from '../../enums/sort-direction.js'
import type { Merge } from '../../merge.js'
import type { Category } from '../../records/field.js'
import { optionalField } from '../../validator.js'
import {
  enumOf,
  optionalText,
  permissionBinding,
  requiredText,
  slugIdParams,
  slugParams,
  withDefault,
  z,
} from '../../validator.js'
import { Slug } from '../../value-objects/slug.js'

/**
 * The input contract of the table field the screen and the API share: the same
 * schema on both sides (_standards/architecture.md §10). `field/fields` and
 * `field/group` validate the same body, because a group field is a field.
 * Category, dropdown option, trash and slug suggestion only the API validates: they follow below,
 * in this same file.
 */

/** The ceiling of a field name. */
export const FIELD_NAME_MAX_LENGTH = 500

/**
 * The field identity: name, slug and type, the same on create and update of
 * `field/fields` and of `field/group`.
 */
export function fieldIdentity(types: ReadonlyArray<FieldType> = FIELD_TYPES) {
  return {
    name: z.string().trim().min(1).max(FIELD_NAME_MAX_LENGTH),
    slug: z.string().trim().max(Slug.MAX_LENGTH).optional(),
    type: enumOf(types),
  }
}

/**
 * Per-context field visibility (list/form/detail). A context without a
 * binding is a hidden field there.
 */
function fieldPermissions() {
  return z
    .object({
      list: permissionBinding(),
      form: permissionBinding(),
      detail: permissionBinding(),
    })
    .nullable()
    .optional()
}

/**
 * The category tree, which is recursive: the shape is checked by a predicate that
 * walks the tree of `{ id, label, children }`, and the type is `Category[]`.
 */
function isCategoryTree(value: unknown, depth = 0): boolean {
  // A category tree of 20 levels is a cycle or a broken client; the
  // cut prevents either of them from becoming a stack overflow.
  if (depth > 20) return false
  if (!Array.isArray(value)) return false

  return value.every((node: unknown) => {
    if (typeof node !== 'object' || node === null) return false
    if (!('id' in node) || typeof node.id !== 'string') return false
    if (!('label' in node) || typeof node.label !== 'string') return false
    if (!('children' in node) || node.children === undefined) return true

    return isCategoryTree(node.children, depth + 1)
  })
}

export function categoryTree() {
  return z.custom<Category[]>((value) => isCategoryTree(value), {
    params: { rule: 'categoryTree' },
  })
}

function relationshipLabelPart() {
  return z.object({
    path: requiredText(),
    label: z.string().trim().max(255).optional(),
  })
}

function relationship() {
  return z.object({
    table: z.object({
      _id: z.string().trim().max(255),
      slug: z.string().trim().max(255),
    }),
    field: z.object({
      _id: z.string().trim().max(255),
      slug: z.string().trim().max(255),
    }),
    order: withDefault(enumOf(SORT_DIRECTIONS), SORT_DIRECTION.ASC),
    customLabel: z.boolean().optional(),
    labelParts: z.array(relationshipLabelPart()).optional(),
    labelSeparator: z.string().max(255).optional(),
    // Per-side config (pivot): onDelete + source visibility + mirror side.
    visible: z.boolean().optional(),
    onDelete: z.enum(RELATIONSHIP_ON_DELETE).optional(),
    mirror: z
      .object({
        multiple: withDefault(z.boolean(), false),
        visible: withDefault(z.boolean(), false),
        label: z.string().trim().max(255).optional(),
      })
      .optional(),
    // Back-pointer to the relationship definition (pivot) and the side of this
    // endpoint, materialized in the backend; exposed so the screen manages the link.
    relationshipId: optionalText(),
    side: z.enum(RELATIONSHIP_SIDE).nullable().optional(),
    // Form mode: select (multi-select) | manage (inner tables).
    formMode: z.enum(['select', 'manage']).optional(),
    // Numeric limit of links on this side (null = unlimited, only for multiple).
    max: z.number().int().positive().nullable().optional(),
  })
}

export function fieldDropdown() {
  return z.object({
    id: z.string().trim().max(255),
    label: z.string().trim().max(255),
    color: z.string().max(255).nullable().optional(),
    sortField: z.string().max(255).nullable().optional(),
    sortDirection: enumOf(SORT_DIRECTIONS).nullable().optional(),
  })
}

/** A parameter of a validation rule: text, number, boolean, null or a list. */
function validationConfigValue() {
  return z.union([
    z.string().max(4096),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(z.union([z.string().max(4096), z.number()])),
  ])
}

/**
 * A validation rule configured on the field: `{ rule, config }`. `config`
 * carries the rule's parameters (range uses `{ min, max }`; is-not uses
 * `{ values }`); empty for rules without parameters.
 */
export function fieldValidation() {
  return z.object({
    rule: z.enum(FIELD_VALIDATION),
    config: withDefault(z.record(z.string(), validationConfigValue()), {}),
  })
}

/**
 * Accepts null and undefined -- clients that resend the raw field from the GET -- and
 * returns `[]`.
 */
export function fieldValidations() {
  return withDefault(z.array(fieldValidation()), [])
}

/** A field configuration `boolean`, with the model default. */
function fieldFlag(fallback: boolean) {
  return withDefault(z.boolean(), fallback)
}

export function fieldFormat() {
  return withDefault(enumOf(FIELD_FORMATS), null)
}

/** The field width in a context, as a percentage. */
function fieldWidth(fallback: number) {
  // O mesmo teto que a tela aplica: coluna maior que isso so empurra a
  // grade para fora da tela (FE-120). So o ausente ganha o padrao. `null` e
  // valor gravavel (largura automatica): trocar null por 50 fazia o
  // "reexibir campo" (olho) mudar as larguras de quem nunca as definiu (#38).
  return z.number().min(0).max(2000).nullable().default(fallback)
}

/**
 * A custom label per context. NO default on the object: absent stays
 * `undefined` so whoever omits `label` (e.g. a visibility toggle) never
 * erases the existing labels. Empty becomes null, and the field name applies.
 */
function fieldLabel() {
  return z
    .object({
      list: optionalText(120),
      filter: optionalText(120),
      form: optionalText(120),
      detail: optionalText(120),
    })
    .nullable()
    .optional()
}

/** Text in a simple field, a list in a `multiple` field. */
function textOrTextList() {
  return z
    .union([z.string().max(2048), z.array(z.string().max(2048))])
    .nullable()
    .optional()
}

/** The group may come only as a slug or as the whole object. */
function slugOrGroup() {
  return z
    .union([
      z.string().trim().max(Slug.MAX_LENGTH),
      z.object({
        _id: optionalText(),
        slug: z.string().trim().max(Slug.MAX_LENGTH),
      }),
    ])
    .nullable()
    .optional()
}

/** The configuration fields field create and update share. */
export function fieldConfigurationFields() {
  return {
    required: fieldFlag(false),
    multiple: fieldFlag(false),
    format: fieldFormat(),
    validations: fieldValidations(),
    // Shows the field in the filter bar (UX config, not a permission).
    showInFilter: fieldFlag(false),
    // FIELD_GROUP child fields: eligibility + visibility in the parent table's general
    // listing. Optional: absent does not touch the written value.
    showInParentList: z.boolean().optional(),
    visibleInParentList: z.boolean().optional(),
    permissions: fieldPermissions(),
    widthInForm: fieldWidth(50),
    widthInList: fieldWidth(10),
    widthInDetail: fieldWidth(50),
    // Limit of chips shown before summarizing the rest as "+N".
    // null = no limit, shows every selected one.
    visibleChipsLimit: withDefault(z.number().int().positive(), null),
    // The field help text; empty becomes null.
    tip: withDefault(z.string().trim().max(500), null),
    htmlContent: withDefault(
      z
        .string()
        .trim()
        .max(1024 * 1024),
      null,
    ),
    // NO default: with `false` the omitted key arrived as "unlock" and
    // no locked field accepted even the visibility change.
    locked: z.boolean().optional(),
    label: fieldLabel(),
    defaultValue: textOrTextList(),
    relationship: relationship().nullable().optional(),
    // Accepts null besides undefined: clients that resend the raw field from the GET
    // send dropdown/category as null, and the value becomes [].
    dropdown: withDefault(z.array(fieldDropdown()), []),
    allowCustomDropdownOptions: fieldFlag(false),
    allowCreateRelationshipRecords: fieldFlag(false),
    fillWithCurrentUserWhenEmpty: fieldFlag(false),
    fillWithCurrentUserGroupsWhenEmpty: fieldFlag(false),
    category: withDefault(categoryTree(), []),
    group: slugOrGroup(),
  }
}

/**
 * The field create body. A native type (STATUS, CREATOR...) is only born through the
 * platform, hence the list of configurable types.
 */
export function fieldCreateBody() {
  return {
    ...fieldIdentity(CONFIGURABLE_FIELD_TYPES),
    ...fieldConfigurationFields(),
  }
}

/** The field update body: the identity, the configuration and the trash. */
export function fieldUpdateBody() {
  return {
    ...fieldIdentity(),
    ...fieldConfigurationFields(),
    // Only the flag: the trash date comes from the server clock (`backend.md`
    // §5.7), and a `trashedAt` an old screen still sends is dropped by the parse.
    trashed: fieldFlag(false),
  }
}

export const WorkspaceFieldCreateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(fieldCreateBody()),
})

export const WorkspaceFieldUpdateValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(fieldUpdateBody()),
})

/**
 * Entry of the `field/fields` slice. Single source: the generator derives from here the route's JSON
 * Schema, reading the controller's `validate()`. Create and edit are the
 * same body as the field screen: the schemas above.
 */

export type WorkspaceFieldShowPayload = z.infer<
  typeof WorkspaceFieldShowValidator
>
export type WorkspaceFieldArchivePayload = z.infer<
  typeof WorkspaceFieldShowValidator
>
export type WorkspaceFieldUnarchivePayload = z.infer<
  typeof WorkspaceFieldShowValidator
>

/** The schema pieces of workspace/fields: Zod factories its validators share. */
export class WorkspaceFieldsSchemas {
  // ── Exclusao ──────────────────────────────────────────────────────────
  static readonly tableFieldDeleteQuery = () => {
    return {
      group: z.string().trim().max(255).optional(),
    }
  }

  // ── Categorias ────────────────────────────────────────────────────────
  static readonly tableFieldAddCategoryBody = () => {
    return {
      label: requiredText(),
      parentId: optionalText(),
    }
  }

  static readonly tableFieldAddDropdownOptionBody = () => {
    return {
      // Optional: the screen selects the option right away, with the id it generated, and
      // sending the same id keeps the selection valid after saving.
      id: optionalField(requiredText(64)),
      label: requiredText(),
      color: optionalText(32),
    }
  }

  static readonly tableFieldDeleteCategoryParams = () => {
    return {
      ...slugIdParams(),
      categoryId: requiredText(),
    }
  }

  /**
   * Rename and/or move a node. `parentId` absent keeps the parent and `null`
   * is the root; `index` absent keeps the position (or goes last, with a new
   * parent).
   */
  static readonly tableFieldEditCategoryBody = () => {
    return {
      label: optionalField(requiredText()),
      parentId: optionalText(),
      index: z.number().int().min(0).optional(),
    }
  }

  /** Copy and paste a node: the copy goes last under `parentId` (`null`, the root). */
  static readonly tableFieldCopyCategoryBody = () => {
    return {
      parentId: optionalText(),
    }
  }

  /**
   * Who sees and who edits the items of the folder. `null` inherits from the
   * parent folder; an absent action too.
   */
  static readonly tableFieldCategoryPermissionsBody = () => {
    return {
      VIEW_ROW: permissionBinding().nullable().optional(),
      UPDATE_ROW: permissionBinding().nullable().optional(),
    }
  }

  // ── Slug suggestion ──────────────────────────────────────────────────
  static readonly tableFieldSuggestSlugBody = () => {
    return {
      name: z.string().trim().min(1).max(FIELD_NAME_MAX_LENGTH),
    }
  }
}

export type WorkspaceFieldDeletePayload = Merge<
  z.infer<typeof WorkspaceFieldShowValidator>,
  z.infer<typeof WorkspaceFieldDeleteValidator>['query']
>

export type WorkspaceFieldAddCategoryPayload = Merge<
  z.infer<typeof WorkspaceFieldShowValidator>,
  z.infer<typeof WorkspaceFieldAddCategoryValidator>['body']
>

export type WorkspaceFieldDeleteCategoryPayload = z.infer<
  typeof WorkspaceFieldDeleteCategoryValidator
>

export type WorkspaceFieldEditCategoryPayload = Merge<
  z.infer<typeof WorkspaceFieldEditCategoryValidator>['params'],
  z.infer<typeof WorkspaceFieldEditCategoryValidator>['body']
>

export type WorkspaceFieldCopyCategoryPayload = Merge<
  z.infer<typeof WorkspaceFieldCopyCategoryValidator>['params'],
  z.infer<typeof WorkspaceFieldCopyCategoryValidator>['body']
>

export type WorkspaceFieldCategoryPermissionsPayload = Merge<
  z.infer<typeof WorkspaceFieldCategoryPermissionsValidator>['params'],
  z.infer<typeof WorkspaceFieldCategoryPermissionsValidator>['body']
>

export type WorkspaceFieldSuggestSlugPayload = Merge<
  z.infer<typeof WorkspaceFieldSuggestSlugValidator>['body'],
  { readonly tableSlug: string }
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceFieldAddCategoryValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldAddCategoryBody()),
})

export const WorkspaceFieldAddDropdownOptionValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldAddDropdownOptionBody()),
})

export const WorkspaceFieldDeleteCategoryValidator = z.object(
  WorkspaceFieldsSchemas.tableFieldDeleteCategoryParams(),
)

export const WorkspaceFieldEditCategoryValidator = z.object({
  params: z.object(WorkspaceFieldsSchemas.tableFieldDeleteCategoryParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldEditCategoryBody()),
})

export const WorkspaceFieldCopyCategoryValidator = z.object({
  params: z.object(WorkspaceFieldsSchemas.tableFieldDeleteCategoryParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldCopyCategoryBody()),
})

export const WorkspaceFieldCategoryPermissionsValidator = z.object({
  params: z.object(WorkspaceFieldsSchemas.tableFieldDeleteCategoryParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldCategoryPermissionsBody()),
})

export const WorkspaceFieldDeleteValidator = z.object({
  params: z.object(slugIdParams()),
  query: z.object(WorkspaceFieldsSchemas.tableFieldDeleteQuery()),
})

export const WorkspaceFieldUnarchiveValidator = z.object(slugIdParams())

export const WorkspaceFieldArchiveValidator = z.object(slugIdParams())

export const WorkspaceFieldShowValidator = z.object(slugIdParams())

export const WorkspaceFieldSuggestSlugValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceFieldsSchemas.tableFieldSuggestSlugBody()),
})
