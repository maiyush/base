import type {
  Category,
  Field,
  Row,
  JsonObject,
  RowFieldGroupItem,
  RowInferredValue,
  RowWriteValue,
} from '@lowcodejs/shared'

import { logger } from '#core/logger'
import type {
  RowHooks,
  RowSaveHook,
  RowTable,
} from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'

/**
 * Value of a field in the document the sandbox receives: the same as the write
 * document, plus the whole user in USER fields -- the script reads
 * `doc.responsavel.email`, not the id.
 */
export type ScriptDocumentValue = RowWriteValue | RowInferredValue

export type ScriptDocument = { [slug: string]: ScriptDocumentValue }

/** Types of the user script executor and of the APIs the sandbox exposes. */

export type ExecutionErrorType = 'syntax' | 'runtime' | 'timeout' | 'unknown'

export type ExecutionError = {
  type: ExecutionErrorType
  message: string
  line?: number
  column?: number
}

export type ExecutionResult = {
  success: boolean
  error?: ExecutionError
  logs: string[]
}

export type UserAction =
  | 'novo_registro'
  | 'editar_registro'
  | 'excluir_registro'
  | 'carregamento_formulario'

export type ExecutionMoment =
  'carregamento_formulario' | 'antes_salvar' | 'depois_salvar'

export type TableInfo = {
  readonly _id: string
  readonly name: string
  readonly slug: string
}

export type ExecutionContext = {
  userAction: UserAction
  executionMoment: ExecutionMoment
  userId?: string
  isNew?: boolean
  tableInfo?: TableInfo
  /**
   * True when the script is fired by the `RowStore` `insert()`/`save()`
   * (`rowHooks`), and not by the controller use-case. Since `create`
   * runs beforeSave in BOTH layers (use-case + hook), scripts with side
   * effects (email/notification) must use this flag to avoid duplicating.
   */
  viaSaveHook?: boolean
  /**
   * Record state BEFORE the save (only on update through the use-case). `null` on
   * create. Lets the script compare previous × new value (e.g. detecting
   * new messages added to a group).
   */
  previous?: Row | null
}

export type FieldDefinition = {
  slug: string
  type: string
  name: string
  multiple?: boolean
  // For RELATIONSHIP
  relationship?: {
    table: { _id: string; slug: string }
    field: { _id: string; slug: string }
  }
  // For FIELD_GROUP
  group?: {
    _id?: string
    slug: string
  }
  // For DROPDOWN
  dropdown?: Array<{ id: string; label: string; color?: string | null }>
  // For CATEGORY
  category?: Array<Category>
}

export type ScriptEmailResult = {
  success: boolean
  message: string
  recipients?: number
}

export type FieldApi = {
  get(slug: string): RowInferredValue
  set(slug: string, value: RowInferredValue): void
  getAll(): ScriptDocument
  getLabel(slug: string, value?: string): string
}

export type ContextApi = {
  readonly action: UserAction
  readonly moment: ExecutionMoment
  readonly userId: string
  readonly isNew: boolean
  readonly appUrl: string
  readonly table: TableInfo
  /** True when fired by `RowStore` (see ExecutionContext). */
  readonly reentrant: boolean
  /** Record before the save (update) or null (create). */
  readonly previous: Row | null
}

export type SandboxUser = {
  _id: string
  name: string
  email: string
}

/**
 * What is passed to `users.resolve` / `notify.send`: the value of a
 * USER/CREATOR field read from the script `doc` -- a loose id, a populated document,
 * an ObjectId or a list of them.
 */
export type SandboxUserRef = ScriptDocumentValue | RowFieldGroupItem

export type UsersApi = {
  /** Resolves ids (string | populated object | ObjectId | array of them) into users. */
  resolve(ids: SandboxUserRef): Promise<SandboxUser[]>
  /** Shortcut that returns only the valid and unique emails of the given ids. */
  emails(ids: SandboxUserRef): Promise<string[]>
}

export type NotifyInput = {
  userIds: SandboxUserRef
  title: string
  body?: string | null
  action?: {
    type: 'route' | 'url'
    href: string
    label?: string | null
  } | null
  source?: {
    pkg?: string | null
    tableSlug?: string | null
    rowId?: string | null
    anchorId?: string | null
  } | null
  /** Notification type (NOTIFICATION_TYPE). Default: GENERIC. */
  type?: string
}

export type NotifyApi = {
  /** Creates in-app notifications (one per user) and emits through the socket. */
  send(input: NotifyInput): Promise<{ success: boolean; recipients: number }>
}

export type EmailApi = {
  send(to: string[], subject: string, body: string): Promise<ScriptEmailResult>
  sendTemplate(
    to: string[],
    subject: string,
    message: string,
    data?: JsonObject,
  ): Promise<ScriptEmailResult>
}

export type UtilsApi = {
  today(): Date
  now(): Date
  formatDate(date: Date, format?: string): string
  sha256(text: string): string
  uuid(): string
}

export type SandboxGlobals = {
  field: FieldApi
  context: ContextApi
  email: EmailApi
  users: UsersApi
  notify: NotifyApi
  utils: UtilsApi
  console: {
    log: (...args: unknown[]) => void
    warn: (...args: unknown[]) => void
    error: (...args: unknown[]) => void
  }
}

export type ScriptExecutionInput = {
  readonly code: string
  readonly doc: ScriptDocument
  readonly tableSlug: string
  readonly fields: FieldDefinition[]
  readonly context: ExecutionContext
  /** Execution time cap; the runner applies the 5s default. */
  readonly timeout?: number
}

export abstract class ScriptExecutionContract {
  abstract execute(input: ScriptExecutionInput): Promise<ExecutionResult>

  /**
   * The table `beforeSave`/`afterSave` scripts as `RowStore` write
   * hooks. A failing `beforeSave` refuses the write (throws); a failing
   * `afterSave` only logs. Concrete here because it only composes `execute`:
   * the real implementation and the double run the same path.
   */
  rowHooks(table: RowTable): RowHooks {
    const hooks: RowHooks = {}
    const beforeSave = table.methods?.beforeSave?.code
    const afterSave = table.methods?.afterSave?.code
    if (beforeSave)
      hooks.beforeSave = this.hook(table, 'antes_salvar', beforeSave)
    if (afterSave)
      hooks.afterSave = this.hook(table, 'depois_salvar', afterSave)
    return hooks
  }

  private sandboxFields(fields: Field[]): FieldDefinition[] {
    return fields.map((f) => ({
      slug: f.slug,
      type: f.type,
      name: f.name,
      multiple: f.multiple ?? false,
      ...(f.relationship && { relationship: f.relationship }),
      ...(f.group && { group: f.group }),
      ...(f.dropdown?.length && { dropdown: f.dropdown }),
      ...(f.category?.length && { category: f.category }),
    }))
  }

  private hook(
    table: RowTable,
    moment: 'antes_salvar' | 'depois_salvar',
    code: string,
  ): RowSaveHook {
    return async ({ doc, isNew }): Promise<void> => {
      let userAction: 'novo_registro' | 'editar_registro' = 'editar_registro'
      if (isNew) userAction = 'novo_registro'
      const result = await this.execute({
        code,
        doc,
        tableSlug: table.slug,
        fields: this.sandboxFields(table.fields ?? []),
        context: {
          userAction,
          executionMoment: moment,
          userId: ObjectIds.refId(doc.creator) ?? undefined,
          isNew,
          viaSaveHook: true,
          tableInfo: {
            _id: table._id?.toString() ?? '',
            name: table.name,
            slug: table.slug,
          },
        },
      })

      if (result.success) return
      if (moment === 'antes_salvar') {
        throw new Error(`Erro no beforeSave: ${result.error?.message}`)
      }
      logger.error(
        { detail: result.error?.message },
        'Erro no afterSave (nao bloqueante):',
      )
    }
  }
}
