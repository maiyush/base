import type {
  Actor,
  TABLE_STYLE,
  Field,
  GroupConfiguration,
  Table,
  Merge,
  ValueOf,
  CloneTablePayload,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import type HTTPException from '#exceptions/http.exception'
import type RowService from '#services/row/row.service'
import type SlugService from '#services/slug/slug.service'

import type TemplateFieldService from './templates/template-field.service'
import type { TemplateFieldSet } from './templates/template-field.service'

export type CloneTableUseCasePayload = Merge<
  Omit<CloneTablePayload, 'copyDataTableIds'>,
  {
    readonly actor: Actor
    readonly copyDataTableIds?: string[]
  }
>

export type CloneTableResponse = Either<
  HTTPException,
  {
    table: Table
    tables?: Table[]
    fieldIdMap: Record<string, string>
    fieldIdMaps?: Record<string, Record<string, string>>
  }
>

/**
 * What the built-in templates use: the descriptors are data with functions, and
 * not container classes, and they receive the use-case dependencies.
 */
export type CloneTableDeps = {
  readonly rowService: RowService
  readonly slugService: SlugService
  readonly templateFields: TemplateFieldService
}

/**
 * The state of a table being cloned: the original, the freshly created copy and the
 * map of old -> new field id. It is the object that crosses the phases, and that is
 * why it lives here and not inside the use-case: the relationship remapping
 * moved to its own service and works on top of it.
 */
export type CloneContext = {
  baseTable: Table
  table: Table
  fields: Field[]
  groups: GroupConfiguration[]
  fieldIdMap: Record<string, string>
}

export type TemplateSeedContext = {
  table: Table
  fields: Field[]
  payload: CloneTableUseCasePayload
  deps: CloneTableDeps
}

/**
 * What changes from one built-in template to another. The skeleton (create natives,
 * build the `_schema`, order and store the table) is identical in the six and lives in the
 * service.
 */
export type TableTemplateDescriptor = {
  description: string
  style: ValueOf<typeof TABLE_STYLE>
  /** `beforeSave` code stored in the table; `null` when there is none. */
  beforeSave: string | null
  buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet>
  /** Optional initial record created right after the table (e.g.: the forum channel). */
  seed?(context: TemplateSeedContext): Promise<void>
}
