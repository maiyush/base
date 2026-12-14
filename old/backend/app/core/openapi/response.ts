import { join } from 'node:path'

import { ModuleScan } from '#core/module-scan'
import { ZodRouteSchema } from '#core/openapi/zod-schema'
import { ERROR_LOG_MODEL } from '#models/error-log'
import { EXTENSION_MODEL } from '#models/extension'
import { FIELD_MODEL } from '#models/field'
import { LOGGER_MODEL } from '#models/logger'
import { MENU_MODEL } from '#models/menu'
import { NOTIFICATION_MODEL } from '#models/notification'
import { PERMISSION_MODEL } from '#models/permission'
import { SETTING_MODEL } from '#models/setting'
import { STORAGE_MODEL } from '#models/storage'
import { TABLE_MODEL } from '#models/table'
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { WORKSPACE_MODEL } from '#models/workspace'
import { WORKSPACE_MEMBER_MODEL } from '#models/workspace-member'

import { OpenApiModelSchema } from './model-schema'
import type { FeatureResponse, ModelResource, SchemaObject } from './types'
import { OpenApiDocs } from './types'

/** The response side of the OpenAPI document: the success shapes per resource and the error components the generated schema calls. */
export class OpenApiResponse {
  /**
   * The shared error component (`openapi.md` #erros-do-use-case):
   * operations that fail with the same status and the same set of `code`s point
   * to a single schema, `Error<Status><Codes in PascalCase, sorted>`, instead of
   * repeating an anonymous schema per route.
   *
   * `errors` must be declared: Fastify removes from the response any
   * property outside the schema, and the controllers propagate `errors`.
   */
  static readonly errorSchemaId = (
    status: number,
    codes: ReadonlyArray<string>,
  ): string => {
    const names = [...new Set(codes)].sort().map((code) =>
      code
        .toLowerCase()
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(''),
    )
    return `Error${status}${names.join('')}`
  }

  /** The component's schema, with the `$id` the kernel registers (`addSchema`). */
  static readonly errorSchema = (
    status: number,
    codes: ReadonlyArray<string>,
  ): SchemaObject => {
    return {
      $id: OpenApiResponse.errorSchemaId(status, codes),
      type: 'object',
      properties: {
        message: { type: 'string' },
        status: { type: 'number', enum: [status] },
        code: { type: 'string', enum: [...new Set(codes)].sort() },
        errors: { type: 'object', additionalProperties: { type: 'string' } },
      },
    }
  }

  /**
   * The error block of a route in `schema.generated.ts`: the description belongs to
   * the operation (it lists its messages); the body points to the component.
   */
  static readonly buildErrorResponse = (
    status: number,
    code: string | ReadonlyArray<string>,
    options: { readonly description: string },
  ): SchemaObject => {
    return {
      description: options.description,
      content: {
        'application/json': {
          schema: {
            $ref: `${OpenApiResponse.errorSchemaId(status, [code].flat())}#`,
          },
        },
      },
    }
  }

  /**
   * The extensions' responses come **from the extensions**: each one declares its own
   * in an `openapi.ts` beside the manifest, and the generator scans the disk to
   * gather them — same mechanics as `loadControllers` and `di-registry`.
   *
   * Before, the twelve entries lived in the literal above, and with them four imports of
   * extension models inside `app/core/`: the lowest layer of the
   * repository depending on optional packages, which were therefore not removable.
   */
  /** The `default` of an extension `openapi.ts`: the map of responses per route. */
  private static readonly isResponseMap = (
    value: unknown,
  ): value is Record<string, FeatureResponse> => {
    return typeof value === 'object' && value !== null
  }

  static readonly loadExtensionResponses = async (): Promise<
    Record<string, FeatureResponse>
  > => {
    const root = join(process.cwd(), 'app/extensions')

    const entries: Record<string, FeatureResponse> = {}
    const files = await ModuleScan.listModuleFiles(
      root,
      /(^|\/)openapi\.(ts|js)$/,
    )

    for (const file of files) {
      const { default: responses } = await ModuleScan.importModule(
        join(root, file),
      )

      if (OpenApiResponse.isResponseMap(responses))
        Object.assign(entries, responses)
    }

    return entries
  }

  /**
   * Climbs the path until it finds the entry. `undefined` is not a resolver failure:
   * it is the signal that the slice is not registered, and the caller emits the warning.
   */
  private static readonly resolve = (
    key: string,
  ): FeatureResponse | undefined => {
    const segments = key.split('/')

    for (let depth = segments.length; depth > 0; depth -= 1) {
      const candidate = RESPONSES[segments.slice(0, depth).join('/')]
      if (candidate) return candidate
    }

    return undefined
  }

  /** The body of a resource, whatever it is. */
  private static readonly itemSchema = (key: string): SchemaObject => {
    const entry = OpenApiResponse.resolve(key)

    if (!entry) return OPEN
    if (OpenApiDocs.isPassthrough(entry)) return OPEN
    if (OpenApiDocs.isEmpty(entry)) return OPEN
    if (OpenApiDocs.isRaw(entry)) return entry.schema
    if (OpenApiDocs.isModelResource(entry))
      return OpenApiModelSchema.modelSchema(entry)

    // Validator schema, for what does not derive from a model.
    return ZodRouteSchema.toRouteSchema(entry)
  }

  /**
   * Does the slice have its own entry in the registry?
   *
   * The generator asks before falling back to the use-case's resolved type: when there
   * is an entry, it wins, because it is the one that carries the `omit` and the list of
   * preloaded relations. Without an entry — the tools case, whose response is
   * assembled from several sources — the type declared in the use-case is the best
   * description available.
   */
  static readonly hasResponse = (key: string): boolean => {
    const entry = OpenApiResponse.resolve(key)
    if (!entry) return false
    return !OpenApiDocs.isPassthrough(entry)
  }

  /** A resource. */
  static readonly detail = (key: string): SchemaObject => {
    return OpenApiResponse.itemSchema(key)
  }

  /**
   * The registry resource plus the fields only that operation adds.
   *
   * `GET /profile` returns the user plus `capabilities` and `groupIds`, and the
   * use-case declares it as `Merge<User, { ... }>`. The registry answers for the
   * first half — with the `password` `omit` — and the second goes in here.
   */
  static readonly merge = (
    base: SchemaObject,
    extra: SchemaObject,
  ): SchemaObject => {
    const own = base.properties
    const added = extra.properties

    if (typeof own !== 'object' || own === null) return base
    if (typeof added !== 'object' || added === null) return base

    return { ...base, properties: { ...own, ...added } }
  }

  /** A raw list, without envelope: whoever returns it does not paginate. */
  static readonly collection = (key: string): SchemaObject => {
    return { type: 'array', items: OpenApiResponse.itemSchema(key) }
  }

  /** The `{ data, meta }` envelope of `Paginated<Entity>`. */
  static readonly paginated = (key: string): SchemaObject => {
    return {
      type: 'object',
      properties: {
        data: { type: 'array', items: OpenApiResponse.itemSchema(key) },
        meta: PAGINATION_META,
      },
    }
  }

  /** `{ data }` without `meta` — a listing the use-case returns wrapped. */
  static readonly wrapped = (key: string): SchemaObject => {
    return {
      type: 'object',
      properties: {
        data: { type: 'array', items: OpenApiResponse.itemSchema(key) },
      },
    }
  }

  /**
   * Download. The body is the file, and its name goes in `Content-Disposition`
   * (exposed by CORS in `start/kernel.ts`).
   */
  static readonly file = (description: string): SchemaObject => {
    return { type: 'string', description }
  }

  /** Operation whose response body is empty. */
  static readonly nothing = (description: string): SchemaObject => {
    return { type: 'null', description }
  }

  /**
   * The JSON `null` body of a 2xx that answers `send(null)`: the client gets
   * `null` with `application/json`, and that is what the document says. `type:
   * 'null'` would drop the `content` from the OpenAPI 3.0 document (the swagger
   * plugin reads it as "no body"); `nullable` + `enum: [null]` is how 3.0 says
   * "only null". The `type` is there because ajv refuses `nullable` without
   * one; the serializer still writes `null`.
   */
  static readonly nullBody = (description: string): SchemaObject => {
    return { type: 'object', nullable: true, enum: [null], description }
  }

  /** Open shape, for what no schema describes. See `OPEN`. */
  static readonly open = (description: string): SchemaObject => {
    return { description }
  }
}

/**
 * The response contract of the whole API, in one place.
 *
 * Before there were 184 `*.schema.ts` — 15,539 lines — each one redrawing in JSON
 * Schema what the model already knows. `table/` redeclared Table in six of its
 * twelve files. Two declarations of the same contract diverge, and here the
 * divergence did not show up as wrong documentation: it showed up as a **field
 * erased from the response**, because in Fastify the `response` is a serialization
 * whitelist.
 *
 * What this file declares is not the response shape: it is the **model** and the
 * list of **preloaded relations**. The rest — name, type, enum, nullability of
 * each field — comes from each model's definition (`defineModel`), in `model-schema.ts`.
 *
 * What does **not** derive from a model does not live here: the use-case return type
 * (`type Response = Either<HTTPException, X>`) already states the shape when X is a
 * literal (`{ deleted: number }`, `null`), and the generator converts it directly. This
 * registry only answers for the **named types**.
 */

// ---------------------------------------------------------------------------
// Recursos reaproveitados
// ---------------------------------------------------------------------------

const PERMISSION: ModelResource = { model: PERMISSION_MODEL }

const STORAGE: ModelResource = { model: STORAGE_MODEL }
const FIELD: ModelResource = { model: FIELD_MODEL }

/** Group in the listing: just enough to label the row. */
const GROUP_REF: ModelResource = {
  model: USER_GROUP_MODEL,
  pick: ['_id', 'name', 'slug'],
}

/** Group in the detail: includes the permissions the edit screen uses. */
const GROUP_FULL: ModelResource = {
  model: USER_GROUP_MODEL,
  relations: { permissions: [PERMISSION] },
}

/**
 * Group in the open catalog (`GET /user-group`, auth-only).
 *
 * The route feeds every group picker and the client's privilege closure
 * (`frontend/src/lib/permission.ts`, which walks `encompasses`), so it
 * needs the topology. What it **cannot** hand out is the authorization
 * matrix: `GROUP_FULL` came out of here with every permission of every group,
 * MASTER included, to any authenticated account — while its siblings
 * `paginated`/`show` gate the same projection with `MANAGE_USER_GROUPS`.
 */
const GROUP_CATALOG: ModelResource = {
  model: USER_GROUP_MODEL,
  pick: ['_id', 'name', 'slug', 'description', 'encompasses'],
}

/**
 * `omit` here **documents**, it does not protect.
 *
 * The response comes out with `additionalProperties: true` — a closed object erases
 * fields the derivation did not see —, so everything in the data reaches the wire,
 * whether it is in `properties` or not. What stops the hash from leaving is the
 * `hidden: true` of `models/user.ts` itself, plus
 * `UserPresenter.response`. This only keeps the published contract
 * honest.
 */
const USER_DETAIL: ModelResource = {
  model: USER_MODEL,
  omit: ['password'],
  relations: { group: GROUP_FULL, groups: [GROUP_REF] },
}

const USER_LIST: ModelResource = {
  model: USER_MODEL,
  omit: ['password'],
  relations: { group: GROUP_REF, groups: [GROUP_REF] },
}

const USER_REF: ModelResource = {
  model: USER_MODEL,
  pick: ['_id', 'name', 'email'],
}

/**
 * The model is not the truth about the **response** when the use-case transforms
 * the field on the way.
 *
 * `FILE_UPLOAD_ACCEPTED` is a `String` in the schema — `'jpg;jpeg;png;pdf'` —, but
 * `show` and `update` return `.split(';')`. Deriving from the model made
 * `fast-json-stringify` coerce the list back to text, and the Settings
 * screen broke on load.
 */
const SETTING: ModelResource = {
  model: SETTING_MODEL,
  fields: {
    FILE_UPLOAD_ACCEPTED: { type: 'array', items: { type: 'string' } },
    // A credential is write-only: `show` and `update` return only which ones have a
    // stored value. It does not derive from the model because it is not a document field.
    SECRETS_CONFIGURED: {
      type: 'object',
      properties: {
        STORAGE_ACCESS_KEY: { type: 'boolean' },
        STORAGE_SECRET_KEY: { type: 'boolean' },
        EMAIL_PROVIDER_PASSWORD: { type: 'boolean' },
        MCP_SERVER_TOKEN: { type: 'boolean' },
        LLM_API_KEY: { type: 'boolean' },
        OPENAI_API_KEY: { type: 'boolean' },
      },
    },
  },
}

/**
 * A row: the system fields around the data.
 *
 * The table's `RowStore` is assembled at runtime from the fields configured in the
 * low-code, so the bottom half cannot be described — and that is why
 * `additionalProperties` stays open. But the top half **is** known
 * (`RowNative`, in `entity/row.entity.ts`), and leaving it out made the contract
 * say "any object" about a response that always carries `_id`,
 * `createdAt` and the trash state.
 */
const ROW = OpenApiDocs.raw({
  type: 'object',
  properties: {
    _id: { type: 'string' },
    status: { type: 'string' },
    // `RowNative` declares `UserRef | string | null`: the value is the populated
    // document or the id as text, depending on the read. No `type` so one is not
    // coerced into the other.
    creator: {},
    updater: {},
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time', nullable: true },
    trashed: { type: 'boolean' },
    trashedAt: { type: 'string', format: 'date-time', nullable: true },
    draftAt: { type: 'string', format: 'date-time', nullable: true },
    sharedRowSlug: { type: 'string', nullable: true },
  },
  additionalProperties: true,
})

/**
 * The analysis of a spreadsheet column. It does not come from any model: it is a
 * computed response, and `table` (the Table model) describes none of this.
 */
const IMPORT_COLUMN = {
  type: 'object',
  properties: {
    index: { type: 'number' },
    name: { type: 'string' },
    suggestedType: { type: 'string' },
    suggestedFormat: { type: 'string', nullable: true },
    suggestedMultiple: { type: 'boolean' },
    sample: { type: 'array', items: { type: 'string' } },
    distinctCount: { type: 'number' },
    emptyCount: { type: 'number' },
    detectedDelimiter: { type: 'string', nullable: true },
    distinctValues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          value: { type: 'string' },
          count: { type: 'number' },
        },
      },
    },
  },
} as const

/** Cell matrix: row -> column, all text. */
const IMPORT_ROWS = {
  type: 'array',
  items: { type: 'array', items: { type: 'string' } },
} as const

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

/**
 * The file batch session, as the routes return it.
 *
 * The model fields are **declared**, and not released by
 * `additionalProperties: true`. In Fastify the `response` is a serialization
 * whitelist: opening the root recovers `trashed` and `trashedAt`, but also publishes
 * the `workspace` -- the environment's internal id -- and every future model field,
 * without review. Declaring the three cost the same.
 */
const ROW_FILE_BATCH = {
  type: 'object',
  properties: {
    _id: { type: 'string' },
    table: { type: 'string' },
    archiveStorage: { type: 'string', nullable: true },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string', nullable: true },
          storage: { type: 'string', nullable: true },
          name: { type: 'string' },
          title: { type: 'string' },
        },
      },
    },
    titleFieldId: { type: 'string', nullable: true },
    fileFieldId: { type: 'string', nullable: true },
    owner: { type: 'string' },
    status: { type: 'string' },
    jobId: { type: 'string', nullable: true },
    counters: {
      type: 'object',
      properties: {
        processed: { type: 'number' },
        total: { type: 'number' },
        errors: { type: 'number' },
      },
    },
    failures: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
    committedAt: { type: 'string', nullable: true },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    trashed: { type: 'boolean' },
    trashedAt: { type: 'string', nullable: true },
  },
} as const

/**
 * Mirrors `Meta` from `entity/shared.entity.ts`. `lastPage` is never zero — an
 * empty list returns 1, otherwise the response would say `page: 1 > lastPage: 0`.
 */
export const PAGINATION_META: SchemaObject = {
  type: 'object',
  properties: {
    total: { type: 'number' },
    perPage: { type: 'number' },
    page: { type: 'number' },
    lastPage: { type: 'number' },
    firstPage: { type: 'number' },
  },
}

/**
 * Keyed by the **controller directory**, relative to `app/features`
 * (or to `extensions`). The lookup climbs: `user/users/paginated` tries the whole
 * key, then `user/users`, then `user`.
 *
 * That is why one entry per slice covers its operations — create,
 * show, update and delete return the same resource —, and an operation that
 * departs from the slice shape gets its own key, with no special case in the generator.
 */
export const RESPONSES: Record<string, FeatureResponse> = {
  chat: OpenApiDocs.passthrough(),
  extension: { model: EXTENSION_MODEL },
  field: FIELD,
  // The three refs `models/logger.ts` preloads. A populated and undeclared relation
  // comes out as an opaque reference — the generator does not invent the shape.
  'logger/audit': {
    model: LOGGER_MODEL,
    relations: { user: USER_REF, creator: USER_REF, updater: USER_REF },
    // Readable label of the cited object, computed on each read.
    fields: { objectLabel: { type: 'string', nullable: true } },
  },
  // `models/error-log.ts` does **not** have `hydrate()`: whoever populates `user` is
  // the use-case itself, and only `paginated` and `show` do it. Declaring the relation
  // on the whole slice would make `resolve` promise an object where the id arrives as
  // text, and the serializer returned `{"0":"6","1":"a",...}`.
  'logger/errors': { model: ERROR_LOG_MODEL },
  'logger/errors/paginated': {
    model: ERROR_LOG_MODEL,
    relations: { user: USER_REF },
  },
  'logger/errors/show': {
    model: ERROR_LOG_MODEL,
    relations: { user: USER_REF },
  },
  menu: { model: MENU_MODEL, relations: { owner: USER_REF } },
  notification: { model: NOTIFICATION_MODEL },
  // Relationship definition and link are assembled by the service from
  // two collections; the contract published today is already open.
  relationship: OpenApiDocs.passthrough(),
  row: ROW,
  setting: SETTING,
  storage: STORAGE,
  table: {
    model: TABLE_MODEL,
    relations: { logo: STORAGE, owner: USER_REF, fields: [FIELD] },
  },
  // File import. None of the six routes returns a table: they return the
  // session, the analysis and the progress. Without its own key the lookup would climb
  // to `table` and the contract would promise the Table model where `{ importId, ... }` arrives.
  //
  // Only these three are here. `commit`, `status` and `errors-csv` declare the
  // body in inline types in the use-case itself, and the generator resolves them through
  // the AST before falling back to the registry -- check `openapi.json` before adding
  // an entry for them, or it becomes a second declaration of the same shape.
  'table/file-import/upload': OpenApiDocs.raw({
    type: 'object',
    properties: {
      importId: { type: 'string' },
      file: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          size: { type: 'number' },
          extension: { type: 'string' },
        },
      },
      sheets: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, name: { type: 'string' } },
        },
      },
      delimiter: { type: 'string', nullable: true },
      encoding: { type: 'string' },
      totalRows: { type: 'number' },
      rawRows: IMPORT_ROWS,
    },
  }),
  'table/file-import/analyze': OpenApiDocs.raw({
    type: 'object',
    properties: {
      suggestedName: { type: 'string' },
      columnCount: { type: 'number' },
      dataRowCount: { type: 'number' },
      columns: { type: 'array', items: IMPORT_COLUMN },
      previewRows: IMPORT_ROWS,
      rawRows: IMPORT_ROWS,
    },
  }),
  'table/file-import/preview-column': OpenApiDocs.raw({
    type: 'object',
    properties: { column: IMPORT_COLUMN },
  }),
  // Count of unread mentions per channel: numbers, never the record. Without
  // its own key the lookup would climb up to `row` and the `response` (serialization
  // whitelist) would erase the `channels` map.
  'row/rows/forum-mentions': OpenApiDocs.raw({
    type: 'object',
    properties: {
      channels: { type: 'object', additionalProperties: { type: 'number' } },
    },
  }),
  // File batch: the three routes return the **session**, never a record.
  // Without its own key the lookup would climb by directory up to `row` and the
  // contract would promise the record envelope -- and since Fastify's `response` is a
  // serialization whitelist, `entries`, `counters` and `failures` would be
  // erased from the response, with no error at all.
  'row/file-batch/archive': OpenApiDocs.raw(ROW_FILE_BATCH),
  'row/file-batch/status': OpenApiDocs.raw(ROW_FILE_BATCH),
  'row/file-batch/commit': OpenApiDocs.raw({
    type: 'object',
    properties: {
      batchId: { type: 'string' },
      jobId: { type: 'string' },
    },
  }),
  // Only the item: the use-case answers a list and the generator already wraps it in `array`.
  'administrator/templates/list': OpenApiDocs.raw({
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      version: { type: 'string' },
      author: { type: 'string' },
      description: { type: ['string', 'null'] },
      previewUrl: { type: ['string', 'null'] },
      customizable: { type: 'array', items: { type: 'string' } },
      fonts: { type: 'array', items: { type: 'string' } },
    },
  }),
  'user/authentication': USER_DETAIL,
  'user/users': USER_DETAIL,
  'user/users/paginated': USER_LIST,
  // User pickers: only `_id` and `name`. Without its own key the lookup would climb
  // up to `user/users` and the contract would promise the account detail (e-mail, group).
  'user/users/lookup': OpenApiDocs.raw({
    type: 'object',
    properties: {
      data: {
        type: 'array',
        items: {
          type: 'object',
          properties: { _id: { type: 'string' }, name: { type: 'string' } },
        },
      },
      meta: PAGINATION_META,
    },
  }),
  'user/users/lookup-show': OpenApiDocs.raw({
    type: 'object',
    properties: { _id: { type: 'string' }, name: { type: 'string' } },
  }),
  'user/users/export-csv': USER_LIST,
  'user/profile': USER_DETAIL,
  'user-group/user-groups': GROUP_FULL,
  // The most specific key wins (`resolve`), and only this route is auth-only.
  'user-group/user-groups/list': GROUP_CATALOG,
  'user-group/permissions': PERMISSION,
  workspace: { model: WORKSPACE_MODEL, relations: { logo: STORAGE } },
  // The members screen shows the group description when choosing; the lean
  // `GROUP_REF` reference serves the user listing, not this one.
  'workspace/groups': {
    model: USER_GROUP_MODEL,
    pick: ['_id', 'name', 'slug', 'description'],
  },
  // `groups` comes from the store's `hydrate()` and holds on every route; `user` only
  // `list` populates. Same trap as `logger/errors`.
  'workspace/members': {
    model: WORKSPACE_MEMBER_MODEL,
    relations: { groups: [GROUP_REF] },
  },
  'workspace/members/list': {
    model: WORKSPACE_MEMBER_MODEL,
    relations: { user: USER_REF, groups: [GROUP_REF] },
  },
}

Object.assign(RESPONSES, await OpenApiResponse.loadExtensionResponses())

/**
 * Unknown shape. **No `type`**, and that is the point:
 * `fast-json-stringify` coerces the value to the declared type, so a
 * `type: 'object'` over a list returns it as `{"0": ...}` and over a
 * text returns it character by character. An empty schema lets it pass as it is.
 */
const OPEN: SchemaObject = {}

// ---------------------------------------------------------------------------
// Envelopes
// ---------------------------------------------------------------------------
