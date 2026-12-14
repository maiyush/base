import { RichText, RowValues } from '@lowcodejs/shared'
import {
  left,
  right,
  FIELD_TYPE,
  TABLE_STYLE,
  KANBAN_ORDER_FIELD_SLUG,
  UserRoles,
} from '@lowcodejs/shared'
import type {
  Either,
  AiAccessCredential,
  Field,
  Row,
  Table,
  User,
  RowFieldGroupItem,
  RowFieldGroupItemValue,
  RowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { ParamMessage, Locale, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { accessDenialException } from '#features/_shared.access-refusal'
import { rowShowException } from '#features/_shared.row-detail'
import { rowCreateException } from '#features/_shared.row-edit'
import { RowEditUseCase } from '#features/_shared.row-edit.base'
import { rowListException } from '#features/_shared.row-list'
import { rowReorderException } from '#features/_shared.row-reorder'
import { NO_LIST, TOOL_BY_NAME } from '#features/workspace/_shared.mcp-tools'
import { ObjectIds } from '#repositories/shared/object-id'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import KanbanBoardService from '#services/kanban-board/kanban-board.service'
import McpArgumentsService from '#services/mcp-arguments/mcp-arguments.service'
import PermissionService from '#services/permission/permission.service'
import { ROW_NATIVE_KEYS } from '#services/row/row.service'
import RowDetailService from '#services/row-detail/row-detail.service'
import RowEditService from '#services/row-edit/row-edit.service'
import RowListService from '#services/row-list/row-list.service'
import RowProjectionService from '#services/row-projection/row-projection.service'
import RowReorderService from '#services/row-reorder/row-reorder.service'
import TypeGuardService from '#services/type-guard/type-guard.service'

/** The credential `AiAccessMiddleware` has already accepted. */
type Credential = Readonly<Pick<AiAccessCredential, 'table' | 'user'>>

/** The board and the credential owner, resolved before the tool runs. */
type McpContext = Readonly<{
  table: Table
  owner: User
}>

type Response = Either<HTTPException, unknown>

/** The actor signals each tool passes to the row services. */
type McpSignals = Readonly<{
  actorUserId: string
  __isOwner: boolean
  __isAdministrator: boolean
  __ownOnly: boolean
}>

/**
 * The Kanban tools, executed over the **same logic** as the REST
 * routes.
 *
 * Creating a card goes through field validation, visibility, row guard,
 * `beforeSave` script and notification; editing, through the same and more. Rewriting that
 * here would duplicate each rule and each guard, and the copy would age on its own — which
 * is exactly the defect a parallel write surface tends to
 * introduce. The agent comes in through the same door as the screen, or does not come in.
 *
 * Each operation calls the same service as the row route (`RowListService`,
 * `RowDetailService`, `RowEditService`, `RowReorderService`) and translates the refusal
 * through the same function of `features/_shared.row-*`: a feature does not import a feature.
 *
 * Authorization is checked **per call**, and not once on the route: a single
 * MCP request carries read and write tools, and they require
 * different permissions.
 */
@Service()
export default class WorkspaceAiAccessMcpUseCase extends RowEditUseCase {
  constructor(
    private readonly permission: PermissionService,
    private readonly rowList: RowListService,
    private readonly rowDetail: RowDetailService,
    protected readonly rowEdit: RowEditService,
    protected readonly projection: RowProjectionService,
    private readonly rowReorder: RowReorderService,
    private readonly typeGuard: TypeGuardService,
    private readonly mcpArguments: McpArgumentsService,
    private readonly kanban: KanbanBoardService,
    private readonly tables: TableRepository,
    private readonly users: UserRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  // ── Campos do quadro ────────────────────────────────────────────────

  private alive(table: Table): Field[] {
    return (table.fields ?? []).filter((field) => !field.trashed)
  }

  private bySlug(
    table: Table,
    slug: string,
    type?: Field['type'],
  ): Field | undefined {
    return this.alive(table).find(
      (field) => field.slug === slug && (!type || field.type === type),
    )
  }

  private firstOfType(table: Table, type: Field['type']): Field | undefined {
    return this.alive(table).find((field) => field.type === type)
  }

  private titleField(table: Table): Field | undefined {
    return (
      this.bySlug(table, 'titulo', FIELD_TYPE.TEXT_SHORT) ??
      this.firstOfType(table, FIELD_TYPE.TEXT_SHORT)
    )
  }

  // ── Reading row values ───────────────────────────────────────

  /** A dropdown arrives as a list even being single; the column is the first. */
  private listOf(row: Row, slug: string | undefined): string | null {
    if (!slug) return null

    const raw = row[slug]

    const list = RowValues.listOrNull(raw)
    if (list) return RowValues.textOrNull(list[0])

    return RowValues.nonEmptyText(raw)
  }

  private orderOf(row: Row): number | null {
    return this.kanban.orderOf(row, KANBAN_ORDER_FIELD_SLUG)
  }

  /**
   * The items of a FIELD_GROUP as raw objects.
   *
   * It does not return `Row`: the read item comes populated (`autor` is a list of
   * `UserRef`, `arquivos` of `Storage`) and forcing the row type here would require
   * a cast. The two consumers need counting and rewriting, and for
   * both a raw map is enough.
   */
  private groupItems(
    row: Row,
    slug: string | undefined,
  ): Array<Record<string, unknown>> {
    if (!slug) return []

    const items: Array<Record<string, unknown>> = []
    for (const item of RowValues.listOrEmpty(row[slug])) {
      if (this.typeGuard.isPlainObject(item)) items.push(item)
    }

    return items
  }

  /**
   * Flattens a FIELD_GROUP item back into a write payload.
   *
   * The group is rewritten **whole** on each change (that is how the screen does it),
   * so the items that already existed go back to the server. They come back
   * populated — `autor` is a list of `{_id, name, email}`, `creator` is an
   * object — and resending that stores the wrong shape. Here the refs become ids and the
   * natives leave.
   */
  private toWritableItem(item: Record<string, unknown>): RowFieldGroupItem {
    const out: RowFieldGroupItem = {}

    for (const [key, value] of Object.entries(item)) {
      if (key === '_id') {
        out._id = String(value)
        continue
      }

      if (ROW_NATIVE_KEYS.some((native) => native === key)) continue

      out[key] = this.toGroupValue(value)
    }

    return out
  }

  /**
   * A read value fits in the group payload, or does not go. A populated ref (`{_id,
   * name, email}`) becomes an id; a date becomes ISO; what does not fit comes out as `null` instead
   * of being resent in the wrong shape — resending the populated object stores
   * garbage in the subdocument.
   */
  private toGroupValue(value: unknown): RowFieldGroupItemValue {
    if (value === null || value === undefined) return null
    const date = RowValues.dateOrNull(value)
    if (date) return date.toISOString()
    const scalar = RowValues.scalarText(value)
    if (scalar !== null) return scalar

    const list = RowValues.listOrNull(value)
    if (list) {
      const ids: string[] = []
      for (const entry of list) {
        const id = ObjectIds.idOfOrNull(entry)
        if (id) ids.push(id)
      }
      return ids
    }

    if (this.typeGuard.isPlainObject(value)) {
      return ObjectIds.idOfOrNull(value._id)
    }

    return null
  }

  // ── Autorizacao ─────────────────────────────────────────────────────

  /**
   * The same decision as the REST routes, with the credential owner as the requester.
   * `authorize` throws when it denies; here the exception becomes a `Left` for the caller to
   * answer the error in the MCP format instead of bringing down the whole request.
   */
  private async authorize(
    t: Translate,
    context: McpContext,
    tool: string,
  ): Promise<
    Either<
      HTTPException,
      { isOwner: boolean; isAdministrator: boolean; ownOnly: boolean }
    >
  > {
    const descriptor = TOOL_BY_NAME[tool]

    if (!descriptor) {
      return left(
        HTTPException.NotFound(t('ai_access.tool_not_found'), 'TOOL_NOT_FOUND'),
      )
    }

    try {
      const result = await this.permission.authorize({
        table: context.table,
        userId: String(context.owner._id),
        // `userRole` **is required** there: `checkTableAccess` refuses as an
        // anonymous visitor whoever arrives without it, and the refusal comes out as
        // `AUTHENTICATION_REQUIRED`, which looks like an invalid credential and is not.
        // The role comes from the main group, through the same function the login uses.
        userRole: UserRoles.resolve(context.owner),
        user: context.owner,
        requiredPermission: descriptor.permission,
        // The method is informative for the decision; the MCP request is always POST, and
        // the tool already carries the permission it requires.
        httpMethod: 'POST',
      })
      if (!result.allowed) return left(accessDenialException(t, result.denial))

      return right({
        isOwner: result.ownership?.isOwner === true,
        isAdministrator: result.ownership?.isAdministrator === true,
        ownOnly: result.ownership?.ownOnly === true,
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/ai-accesses > mcp][authorize][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('ai_access.tool_failed'),
          'WORKSPACE_AI_ACCESS_MCP_ERROR',
        ),
      )
    }
  }

  /**
   * The arguments against the `inputSchema` `tools/list` publishes. The SDK does not
   * validate the call, and the `additionalProperties: false` announced to the agent
   * was worth nothing: an extra argument passed silently, and the agent never knew
   * that what it sent was ignored.
   */
  private invalidArguments(
    t: Translate,
    tool: string,
    args: Record<string, unknown>,
  ): HTTPException | null {
    const schema = TOOL_BY_NAME[tool]?.inputSchema
    if (!schema) return null

    const invalid = (message: ParamMessage): HTTPException =>
      HTTPException.BadRequest(t(message), 'INVALID_PARAMETERS')

    for (const key of Object.keys(args)) {
      if (!(key in schema.properties))
        return invalid({
          key: 'ai_access.argument_not_accepted',
          params: { tool, argument: key },
        })
    }

    for (const key of schema.required ?? []) {
      if (args[key] === undefined)
        return invalid({
          key: 'ai_access.argument_required',
          params: { argument: key },
        })
    }

    for (const [key, value] of Object.entries(args)) {
      const spec = schema.properties[key]
      if (!spec) continue

      if (!this.mcpArguments.matches(value, spec.type))
        return invalid({
          key: 'ai_access.argument_type',
          params: { argument: key, type: spec.type },
        })

      // `String`: the limit comes out raw, as the template literal wrote it.
      const number = RowValues.numberOrNull(value)
      if (number === null) continue
      if (spec.minimum !== undefined && number < spec.minimum)
        return invalid({
          key: 'ai_access.argument_below_minimum',
          params: { argument: key, minimum: String(spec.minimum) },
        })
      if (spec.maximum !== undefined && number > spec.maximum)
        return invalid({
          key: 'ai_access.argument_above_maximum',
          params: { argument: key, maximum: String(spec.maximum) },
        })
    }

    return null
  }

  // ── Ferramentas ─────────────────────────────────────────────────────

  async execute(
    tool: string,
    args: Record<string, unknown>,
    access: Credential,
    locale: Locale,
  ): Promise<Response> {
    const t = this.i18n.translator(locale)
    try {
      // The table comes from the credential, and never from the tool argument: that is what
      // ties the agent to ONE board. No tool accepts a table
      // slug, so there is nothing to forge.
      const table = await this.tables.activeDetail(String(access.table))

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('ai_access.board_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const owner = await this.users.findActiveView(String(access.user))

      if (!owner) {
        return left(
          HTTPException.Unauthorized(
            t('common.agent_credential_invalid'),
            'AUTHENTICATION_REQUIRED',
          ),
        )
      }

      return await this.run(t, tool, args, { table, owner })
    } catch (error) {
      // The `HTTPException` the row driver throws (link violation)
      // arrives through the row services with the original `code`.
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/ai-accesses > mcp][error]')

      return left(
        HTTPException.InternalServerError(
          t('ai_access.tool_failed'),
          'WORKSPACE_AI_ACCESS_MCP_ERROR',
        ),
      )
    }
  }

  private async run(
    t: Translate,
    tool: string,
    args: Record<string, unknown>,
    context: McpContext,
  ): Promise<Response> {
    // The credential is only issued on a Kanban board, and has to stop being valid if
    // the board stops being one: every tool talks about columns and cards.
    if (context.table.style !== TABLE_STYLE.KANBAN) {
      return left(
        HTTPException.UnprocessableEntity(
          t('ai_access.table_not_kanban'),
          'AI_ACCESS_TABLE_NOT_KANBAN',
        ),
      )
    }

    const authorized = await this.authorize(t, context, tool)

    if (authorized.isLeft()) return left(authorized.value)

    const invalid = this.invalidArguments(t, tool, args)
    if (invalid) return left(invalid)

    // A write requested by a credential is not applied (`docs/DECISIONS.md` #37):
    // every assistant write goes through human confirmation on the screen, and this
    // endpoint has no screen. Fail-closed: only the tool that declares itself as a
    // read runs. The refusal is a tool result, and not a protocol
    // error, so the agent reads it and warns whoever operates it.
    if (TOOL_BY_NAME[tool]?.annotations.readOnlyHint !== true) {
      return left(
        HTTPException.Forbidden(
          t('ai_access.confirmation_required'),
          'CONFIRMATION_REQUIRED',
        ),
      )
    }

    const signals: McpSignals = {
      actorUserId: String(context.owner._id),
      __isOwner: authorized.value.isOwner,
      __isAdministrator: authorized.value.isAdministrator,
      __ownOnly: authorized.value.ownOnly,
    }

    const HANDLERS: Readonly<Record<string, () => Promise<Response>>> = {
      board_read: () => this.boardRead(t, context, signals),
      cards_list: () => this.cardsList(t, args, context, signals),
      card_read: () => this.cardRead(t, args, context, signals),
      card_create: () => this.cardCreate(t, args, context, signals),
      card_update: () => this.cardUpdate(t, args, context, signals),
      card_move: () => this.cardMove(t, args, context, signals),
      card_comment: () => this.cardComment(t, args, context, signals),
      card_task_set: () => this.cardTaskSet(t, args, context, signals),
    }

    const handler = HANDLERS[tool]

    if (!handler) {
      return left(
        HTTPException.NotFound(t('ai_access.tool_not_found'), 'TOOL_NOT_FOUND'),
      )
    }

    return handler()
  }

  /** All the cards of the board. Kanban already ignores pagination in the service. */
  private async allRows(
    t: Translate,
    context: McpContext,
    signals: McpSignals,
    search?: string,
  ): Promise<Either<HTTPException, Row[]>> {
    const reader = {
      actorUserId: signals.actorUserId,
      isOwner: signals.__isOwner,
      isAdministrator: signals.__isAdministrator,
    }
    const result = await this.rowList.paginate({
      slug: context.table.slug,
      page: 1,
      perPage: 500,
      search,
      ...reader,
    })

    if (result.isLeft()) return left(rowListException(t, result.value))

    const { data, table, hidden } = result.value
    return right(await this.projection.list(data, { ...reader, table, hidden }))
  }

  private async boardRead(
    t: Translate,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const rows = await this.allRows(t, context, signals)

    if (rows.isLeft()) return left(rows.value)

    const list = this.kanban.listField(context.table)
    const counts = new Map<string, number>()
    let unassigned = 0

    for (const row of rows.value) {
      const value = this.listOf(row, list?.slug)
      if (!value) {
        unassigned += 1
        continue
      }
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }

    const columns = (list?.dropdown ?? []).map((option) => ({
      id: option.id,
      label: option.label,
      cards: counts.get(option.id) ?? 0,
    }))

    return right({
      board: context.table.name,
      slug: context.table.slug,
      listField: list?.slug ?? null,
      columns: [
        ...columns,
        { id: NO_LIST, label: 'Sem lista', cards: unassigned },
      ],
      fields: this.alive(context.table)
        .filter((field) => field.slug !== KANBAN_ORDER_FIELD_SLUG)
        .map((field) => ({
          slug: field.slug,
          name: field.name,
          type: field.type,
          required: field.required === true,
          options: (field.dropdown ?? []).map((option) => ({
            id: option.id,
            label: option.label,
          })),
        })),
      total: rows.value.length,
    })
  }

  /** Card summary: enough to decide, without dumping the whole row. */
  private summarize(row: Row, table: Table): Record<string, unknown> {
    const title = this.titleField(table)
    const list = this.kanban.listField(table)

    let titleValue: unknown = null
    if (title) titleValue = row[title.slug] ?? null

    return {
      id: String(row._id),
      title: titleValue,
      list: this.listOf(row, list?.slug) ?? NO_LIST,
      order: this.orderOf(row),
      tasks: this.groupItems(row, 'tarefas').length,
      comments: this.groupItems(row, 'comentarios').length,
      updatedAt: row.updatedAt ?? null,
    }
  }

  private async cardsList(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const search = this.mcpArguments.text(args, 'search')?.trim() || undefined

    const rows = await this.allRows(t, context, signals, search)

    if (rows.isLeft()) return left(rows.value)

    const list = this.kanban.listField(context.table)
    let selected = rows.value

    const wanted = this.mcpArguments.text(args, 'list')
    if (wanted) {
      selected = selected.filter((row) => {
        const value = this.listOf(row, list?.slug)
        if (wanted === NO_LIST) return !value
        return value === wanted
      })
    }

    selected = [...selected].sort(
      this.kanban.compareByOrder(KANBAN_ORDER_FIELD_SLUG, 'last'),
    )

    let limit = 100
    const asked = this.mcpArguments.number(args, 'limit')
    if (asked !== null && asked > 0) limit = Math.min(asked, 500)

    return right({
      total: selected.length,
      cards: selected
        .slice(0, limit)
        .map((row) => this.summarize(row, context.table)),
    })
  }

  private async readRow(
    t: Translate,
    id: string,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Either<HTTPException, Row>> {
    const reader = {
      actorUserId: signals.actorUserId,
      isOwner: signals.__isOwner,
      isAdministrator: signals.__isAdministrator,
    }
    const result = await this.rowDetail.show({
      slug: context.table.slug,
      _id: id,
      ...reader,
    })

    if (result.isLeft()) return left(rowShowException(t, result.value))

    const { row, table } = result.value
    return right(await this.projection.detail(row, { ...reader, table }))
  }

  /**
   * The items of the card's `slug` FIELD_GROUP, ready for rewriting. The full
   * read is not optional: the group is rewritten whole, and starting from a partial
   * row would delete the items that already existed.
   */
  private async readGroup(
    t: Translate,
    id: string,
    slug: string,
    missing: () => HTTPException,
    context: McpContext,
    signals: McpSignals,
  ): Promise<
    Either<HTTPException, { slug: string; items: RowFieldGroupItem[] }>
  > {
    const field = this.bySlug(context.table, slug, FIELD_TYPE.FIELD_GROUP)

    if (!field) {
      return left(missing())
    }

    const row = await this.readRow(t, id, context, signals)

    if (row.isLeft()) return left(row.value)

    return right({
      slug: field.slug,
      items: this.groupItems(row.value, field.slug).map((item) =>
        this.toWritableItem(item),
      ),
    })
  }

  private requireId(
    t: Translate,
    args: Record<string, unknown>,
  ): Either<HTTPException, string> {
    const id = this.mcpArguments.text(args, 'id')?.trim()
    if (!id) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.card_id_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    return right(id)
  }

  private async cardRead(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const id = this.requireId(t, args)

    if (id.isLeft()) return left(id.value)

    return this.readRow(t, id.value, context, signals)
  }

  private async cardCreate(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const titleText = this.mcpArguments.text(args, 'title')?.trim()
    if (!titleText) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.title_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const data: RowPayload = {}

    const fields = this.mcpArguments.object(args, 'fields')
    if (fields) Object.assign(data, fields)

    const title = this.titleField(context.table)

    if (!title) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.board_title_field_missing'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    data[title.slug] = titleText

    const list = this.kanban.listField(context.table)
    const column = this.mcpArguments.text(args, 'list')

    if (list && column && column !== NO_LIST) {
      data[list.slug] = [column]
    }

    const result = await this.rowEdit.create({
      slug: context.table.slug,
      data,
      actorUserId: signals.actorUserId,
      __isOwner: signals.__isOwner,
      __isAdministrator: signals.__isAdministrator,
    })

    if (result.isLeft()) return left(rowCreateException(t, result.value))

    const { row, table } = result.value
    const projected = await this.projection.detail(row, {
      table,
      actorUserId: signals.actorUserId,
      isOwner: signals.__isOwner,
      isAdministrator: signals.__isAdministrator,
    })
    return right(this.summarize(projected, context.table))
  }

  private async write(
    t: Translate,
    id: string,
    data: RowPayload,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Either<HTTPException, Row>> {
    return this.editRow(t, {
      slug: context.table.slug,
      _id: id,
      data,
      ...signals,
    })
  }

  private async cardUpdate(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const id = this.requireId(t, args)

    if (id.isLeft()) return left(id.value)

    const fields = this.mcpArguments.object(args, 'fields')
    if (!fields) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.fields_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const data: RowPayload = { ...fields }
    const written = await this.write(t, id.value, data, context, signals)

    if (written.isLeft()) return left(written.value)

    return right(this.summarize(written.value, context.table))
  }

  /**
   * Moving is two writes, and not one: the column change goes in its own update
   * (it changes a business field, so it fires script and notification, the same as
   * dragging on the screen) and the positions go together in `reorder`, which stores only the
   * order field. It is the same pair of requests the board makes.
   */
  private async cardMove(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const id = this.requireId(t, args)

    if (id.isLeft()) return left(id.value)

    const target = this.mcpArguments.text(args, 'list')
    if (!target) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.target_column_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const list = this.kanban.listField(context.table)

    if (!list) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.board_column_field_missing'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const known = (list.dropdown ?? []).some((option) => option.id === target)

    if (target !== NO_LIST && !known) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.column_not_found'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    let value: string[] = []
    if (target !== NO_LIST) value = [target]

    const moved = await this.write(
      t,
      id.value,
      { [list.slug]: value },
      context,
      signals,
    )

    if (moved.isLeft()) return left(moved.value)

    // The order only exists if the board already created the field — it is born on demand,
    // on the first drag. Without it, moving still works; it is the position that has
    // nowhere to be stored.
    const orderField = this.bySlug(context.table, KANBAN_ORDER_FIELD_SLUG)

    if (!orderField) {
      return right({
        ...this.summarize(moved.value, context.table),
        positioned: false,
      })
    }

    const rows = await this.allRows(t, context, signals)

    if (rows.isLeft()) return left(rows.value)

    const column = rows.value
      .filter((row) => {
        if (String(row._id) === id.value) return false
        const value_ = this.listOf(row, list.slug)
        if (target === NO_LIST) return !value_
        return value_ === target
      })
      .sort(this.kanban.compareByOrder(KANBAN_ORDER_FIELD_SLUG, 'max'))

    let index = column.length
    const position = this.mcpArguments.number(args, 'position')
    if (position !== null && position >= 1) {
      index = Math.min(Math.trunc(position) - 1, column.length)
    }

    const ordered = [...column]
    ordered.splice(index, 0, moved.value)

    const result = await this.rowReorder.reorder({
      slug: context.table.slug,
      field: KANBAN_ORDER_FIELD_SLUG,
      items: ordered.map((row, position) => ({
        _id: String(row._id),
        order: position + 1,
      })),
      ...signals,
    })

    if (result.isLeft()) return left(rowReorderException(t, result.value))

    return right({
      ...this.summarize(moved.value, context.table),
      list: target,
      order: index + 1,
      positioned: true,
    })
  }

  private async cardComment(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const id = this.requireId(t, args)

    if (id.isLeft()) return left(id.value)

    const text = this.mcpArguments.text(args, 'text')?.trim()
    if (!text) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.comment_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const group = await this.readGroup(
      t,
      id.value,
      'comentarios',
      () =>
        HTTPException.BadRequest(
          t('ai_access.board_comments_field_missing'),
          'INVALID_PARAMETERS',
        ),
      context,
      signals,
    )

    if (group.isLeft()) return left(group.value)

    const updated: RowFieldGroupItem[] = [
      ...group.value.items,
      {
        comentario: RichText.fromPlainText(text),
        autor: [String(context.owner._id)],
        data: this.date.now().toISOString(),
        mencoes: [],
        'mencoes-notificadas': '[]',
      },
    ]

    const written = await this.write(
      t,
      id.value,
      { [group.value.slug]: updated },
      context,
      signals,
    )

    if (written.isLeft()) return left(written.value)

    return right({ id: id.value, comments: updated.length })
  }

  private async cardTaskSet(
    t: Translate,
    args: Record<string, unknown>,
    context: McpContext,
    signals: McpSignals,
  ): Promise<Response> {
    const id = this.requireId(t, args)

    if (id.isLeft()) return left(id.value)

    const index = this.mcpArguments.number(args, 'index')
    if (index === null || index < 1) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.item_position_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const isDone = this.mcpArguments.boolean(args, 'done')
    if (isDone === null) {
      return left(
        HTTPException.BadRequest(
          t('ai_access.item_done_required'),
          'INVALID_PARAMETERS',
        ),
      )
    }

    const group = await this.readGroup(
      t,
      id.value,
      'tarefas',
      () =>
        HTTPException.BadRequest(
          t('ai_access.board_checklist_missing'),
          'INVALID_PARAMETERS',
        ),
      context,
      signals,
    )

    if (group.isLeft()) return left(group.value)

    const items = group.value.items

    const position = Math.trunc(index) - 1

    if (position >= items.length) {
      return left(
        HTTPException.NotFound(
          t('ai_access.checklist_item_not_found'),
          'RESOURCE_NOT_FOUND',
        ),
      )
    }

    // `realizado` is a two-option dropdown in the template, and not a boolean.
    let done = ['nao']
    if (isDone) done = ['sim']

    items[position] = { ...items[position], realizado: done }

    const written = await this.write(
      t,
      id.value,
      { [group.value.slug]: items },
      context,
      signals,
    )

    if (written.isLeft()) return left(written.value)

    return right({ id: id.value, index, done: isDone })
  }
}
