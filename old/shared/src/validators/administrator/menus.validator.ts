import { MENU_ITEM_TYPE } from '../../enums/menu.js'
import type { Merge } from '../../merge.js'
import { BULK_IDS_MAX, objectId, ValidatorRules } from '../../validator.js'
import {
  identifier,
  optionalText,
  partialFields,
  permissionBinding,
  requiredText,
  requiredWhen,
  safeHref,
  z,
} from '../../validator.js'

/**
 * The input contract of the menu item the screen and the API share: the same
 * schema on both sides (_standards/architecture.md §10). Listing, trash,
 * reordering and bulk operations only the API validates: they
 * follow below, in this same file.
 *
 * The rules that cross fields -- url required in EXTERNAL, html in PAGE,
 * extension in EXTENSION_MODULE -- are `requiredWhen`, which reads the sibling field in the
 * payload itself: the error comes out pointing to the field instead of the object.
 *
 * The `slug` does not go in: deriving a slug is a business rule, and whoever builds it is the
 * use-case.
 */

/** Visibility of the menu option (Group, Public or Nobody). */
function menuVisibility() {
  return permissionBinding().nullable().optional()
}

/** The extension module the option opens, when the type is EXTENSION_MODULE. */
function menuExtension() {
  return z.object({
    pkg: requiredText(),
    extensionId: requiredText(),
  })
}

function menuType() {
  return z.enum(MENU_ITEM_TYPE)
}

/** The page body, required when the type is PAGE. */
function menuHtml() {
  // Texto rico de pagina inteira: tag e atributo inflam o tamanho, entao o
  // teto e alto. Ele existe para o corpo absurdo nao chegar ao Mongo como
  // 500, e nao para limitar quem escreve uma pagina de verdade.
  return z.string().max(500_000).nullable().optional()
}

/**
 * The link destination, required when the type is EXTERNAL. It becomes an `<a href>` in
 * everyone's sidebar: without `safeHref`, whoever has `MANAGE_MENU` wrote
 * `javascript:...` through the API.
 */
function menuUrl() {
  return safeHref().nullable().optional()
}

/**
 * The absolute address of a storage object: `http(s)://host/storage/<key>`
 * or, with the workspace prefix, `/storage/<workspace>/<key>` -- the same shape
 * the re-signing hook recognizes. No `@` in the host (embedded credential);
 * the query (signature) does not matter. A regex and not `URL`: the shared package
 * does not carry the DOM nor the Node types.
 */
const STORAGE_ADDRESS =
  /^https?:\/\/[^\s/?#@\\]+\/storage\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)?(?:[?#]\S*)?$/i

/**
 * Is the address that of a storage object? The origin is checked in the backend,
 * against the API's public URL.
 */
export function isStorageAddress(value: string): boolean {
  if (!STORAGE_ADDRESS.test(value)) return false

  const [path = ''] = value.split(/[?#]/)
  return !path.includes('..')
}

/** The field carries the address of a storage object (empty passes). */
export function storageAddress() {
  return z
    .string()
    .trim()
    .max(2048)
    .refine((value) => value === '' || isStorageAddress(value), {
      params: { rule: 'storageAddress' },
    })
}

/**
 * The menu option icon: it becomes an `<img src>` in everyone's sidebar. Only
 * an image from this installation's storage: an external address made the browser of
 * each user fetch whatever host whoever has `MANAGE_MENU` chose
 * (tracking, leaked IP and Referer).
 */
function menuIcon() {
  return storageAddress().nullable().optional()
}

/** The fields that are never `null`; the edit derives them from here. */
function menuFields() {
  return {
    name: requiredText(),
    type: menuType(),
    order: z.number().int().min(0),
    isInitial: z.boolean(),
  }
}

/** The fields that accept `null` (clearing), the same on creation and on edit. */
function menuClearableFields() {
  return {
    table: optionalText(),
    html: menuHtml(),
    url: menuUrl(),
    icon: menuIcon(),
    visibility: menuVisibility(),
  }
}

export function menuCreateBody() {
  const { order, isInitial, ...required } = menuFields()
  return {
    ...required,
    ...menuClearableFields(),
    // On create, a missing `parent` is the root. On update it gets no default: there
    // `undefined` means "do not touch" and `null`, "move to the root", and forcing
    // the default reparented every partial PATCH.
    parent: z.string().trim().max(255).nullable().default(null),
    order: order.optional(),
    isInitial: isInitial.optional(),
    extension: menuExtension().nullable().optional(),
  }
}

export function menuUpdateBody() {
  return {
    ...partialFields(menuFields()),
    ...menuClearableFields(),
    parent: optionalText(),
    extension: menuExtension().nullable().optional(),
  }
}

function isMenuType(type: string) {
  return (value: unknown) => value === type
}

export const AdministratorMenuCreateValidator = requiredWhen(
  requiredWhen(
    requiredWhen(
      z.object(menuCreateBody()),
      'type',
      isMenuType(MENU_ITEM_TYPE.PAGE),
      ['html'],
    ),
    'type',
    isMenuType(MENU_ITEM_TYPE.EXTERNAL),
    ['url'],
  ),
  'type',
  isMenuType(MENU_ITEM_TYPE.EXTENSION_MODULE),
  ['extension'],
)
export type AdministratorMenuCreatePayload = z.infer<
  typeof AdministratorMenuCreateValidator
>

/**
 * The edit repeats the create rule for `html` and `url`: a PATCH that sets the type to PAGE or
 * EXTERNAL carries the content of that type in the same body. The `extension` stays out
 * (the use-case refuses a module without extension with its own code).
 */
export const AdministratorMenuUpdateValidator = z.object({
  params: z.object(identifier()),
  body: requiredWhen(
    requiredWhen(
      z.object(menuUpdateBody()),
      'type',
      isMenuType(MENU_ITEM_TYPE.PAGE),
      ['html'],
    ),
    'type',
    isMenuType(MENU_ITEM_TYPE.EXTERNAL),
    ['url'],
  ),
})

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const MENU_SORT_COLUMNS = [
  'name',
  'position',
  'slug',
  'type',
  'created-at',
] as const

/** Only the paginated list also sorts by owner. */
export const MENU_PAGINATED_SORT_COLUMNS = ['owner'] as const

/**
 * Entry of the `menu` slice. Single source: the generator derives from here the route's
 * JSON Schema, reading the controller's `validate()`.
 *
 * Create and edit are the same schema in the form: the schemas above, with the rules that cross
 * fields and the refusal of an unsafe `href`.
 */

/** The schema pieces of administrator/menus: Zod factories its validators share. */
export class AdministratorMenusSchemas {
  /** Search and sorting common to list and export. */
  static readonly menuFilterFields = () => {
    return {
      search: ValidatorRules.search(),
      trashed: ValidatorRules.boolFlag(),
      ...ValidatorRules.sortFields(MENU_SORT_COLUMNS),
    }
  }

  static readonly menuPaginatedQuery = () => {
    return {
      ...AdministratorMenusSchemas.menuFilterFields(),
      ...ValidatorRules.paginationFields(),
      ...ValidatorRules.sortFields(MENU_PAGINATED_SORT_COLUMNS),
    }
  }

  static readonly menuReorderBody = () => {
    return {
      // Each item is one query and one write; the ceiling is that of the bulk
      // operations. The empty list stays refused in the use-case, with 400.
      items: z
        .array(
          z.object({
            _id: objectId(),
            order: z.number().int().min(0),
            parent: optionalText(),
          }),
        )
        .max(BULK_IDS_MAX),
    }
  }

  /** `ids` of the three bulk operations. */
  static readonly menuBulkIdsBody = () => {
    return { ids: ValidatorRules.bulkIds() }
  }
}

export type AdministratorMenuUpdatePayload = Merge<
  z.infer<typeof AdministratorMenuShowValidator>,
  z.infer<typeof AdministratorMenuUpdateValidator>['body']
>

export type AdministratorMenuPaginatePayload = z.infer<
  typeof AdministratorMenuPaginateValidator
>

export type AdministratorMenuExportCsvPayload = z.infer<
  typeof AdministratorMenuExportCsvValidator
>

export type AdministratorMenuShowPayload = z.infer<
  typeof AdministratorMenuShowValidator
>
export type AdministratorMenuArchivePayload = z.infer<
  typeof AdministratorMenuShowValidator
>
export type AdministratorMenuUnarchivePayload = z.infer<
  typeof AdministratorMenuShowValidator
>
export type AdministratorMenuDeletePayload = z.infer<
  typeof AdministratorMenuShowValidator
>

export type AdministratorMenuReorderPayload = z.infer<
  typeof AdministratorMenuReorderValidator
>

export type AdministratorMenuBulkArchivePayload = z.infer<
  typeof AdministratorMenuBulkDeleteValidator
>
export type AdministratorMenuBulkUnarchivePayload = z.infer<
  typeof AdministratorMenuBulkDeleteValidator
>
export type AdministratorMenuBulkDeletePayload = z.infer<
  typeof AdministratorMenuBulkDeleteValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorMenuBulkDeleteValidator = z.object(
  AdministratorMenusSchemas.menuBulkIdsBody(),
)

export const AdministratorMenuBulkUnarchiveValidator = z.object(
  AdministratorMenusSchemas.menuBulkIdsBody(),
)

export const AdministratorMenuBulkArchiveValidator = z.object(
  AdministratorMenusSchemas.menuBulkIdsBody(),
)

export const AdministratorMenuDeleteValidator = z.object(identifier())

export const AdministratorMenuExportCsvValidator = z.object(
  AdministratorMenusSchemas.menuFilterFields(),
)

export const AdministratorMenuPaginateValidator = z.object(
  AdministratorMenusSchemas.menuPaginatedQuery(),
)

export const AdministratorMenuUnarchiveValidator = z.object(identifier())

export const AdministratorMenuReorderValidator = z.object(
  AdministratorMenusSchemas.menuReorderBody(),
)

export const AdministratorMenuArchiveValidator = z.object(identifier())

export const AdministratorMenuShowValidator = z.object(identifier())

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type AdministratorMenuPaginateQuery = Partial<
  z.infer<typeof AdministratorMenuPaginateValidator>
>
