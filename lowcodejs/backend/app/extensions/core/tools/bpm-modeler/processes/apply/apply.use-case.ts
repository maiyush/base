import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_STYLE,
  TABLE_ID_DENIAL,
  UserRoles,
  TableOwnership,
  FIELD_NATIVE_LIST,
  ROLE,
} from '@lowcodejs/shared'
import type { Actor, Table, BpmApplyRow } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { I18nText } from '#core/i18n'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type {
  BpmElement,
  BpmElementType,
  BpmMethodKey,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import BpmnCodegenService from '#extensions/core/tools/bpm-modeler/bpmn-codegen.service'
import type { FormSchema } from '#extensions/core/tools/bpm-modeler/bpmn-codegen.service'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import type { ParsedElement } from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessDiagramBase } from '#extensions/core/tools/bpm-modeler/processes/_shared.bpm-process-diagram.base'
import {
  accessDenialException,
  tableProvisionException,
} from '#extensions/core/tools/bpm-modeler/processes/_shared.process-refusal'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TablePurgeService from '#services/table-purge/table-purge.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Result<T> = Either<HTTPException, T>

export type ApplyResult = {
  elements: Array<BpmElement>
  /** What Save did, for the toast: tables created and methods touched. */
  createdTables: Array<{ _id: string; name: string; slug: string }>
  touchedMethods: Array<{ tableSlug: string; methodKey: BpmMethodKey }>
}

/**
 * What an apply carries from one step to another: the tables it created (for the
 * toast and for the undo) and the method code of each table it touched, as it was
 * before the first write (for the undo).
 */
type ApplyTrail = {
  readonly created: ApplyResult['createdTables']
  readonly purgeable: Array<Pick<Table, '_id' | 'slug' | 'fields'>>
  readonly methodsBefore: Map<
    string,
    {
      readonly table: Table
      readonly methodKey: BpmMethodKey
      readonly code: string | null
    }
  >
}

/** Which table hook the code of each type goes into. A table, not an `if` chain. */
const METHOD_KEY_BY_TYPE = {
  userTask: null,
  serviceTask: 'afterSave',
  sendTask: 'afterSave',
  businessRuleTask: 'beforeSave',
  exclusiveGateway: 'beforeSave',
} as const satisfies Record<BpmElementType, BpmMethodKey | null>

/** Without a drawn form, the new table is born with only "Nome" (required). */
const DEFAULT_FORM: FormSchema = {
  components: [
    {
      type: 'textfield',
      key: 'nome',
      label: 'Nome',
      validate: { required: true },
    },
  ],
}

@Service()
export default class BpmModelerProcessApplyUseCase extends BpmProcessDiagramBase {
  constructor(
    private readonly slugService: SlugService,
    private readonly fields: FieldRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly rowStores: RowRepository,
    diagram: BpmnDiagramService,
    private readonly codegen: BpmnCodegenService,
    processes: BpmProcessRepository,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly transaction: UnitOfWork,
    private readonly tablePurge: TablePurgeService,
    private readonly i18n: I18nService,
  ) {
    super(diagram, processes)
  }

  /**
   * Applies the decisions of the mapping screen.
   *
   * Order: the userTasks' tables first (the other rows depend on them),
   * then the methods, and the document last. Mongo runs without a transaction
   * (DECISIONS #69), so a failure after the first write is undone by hand
   * (`backend.md` §4.2): the tables this apply created are purged and the
   * methods of the existing tables get their code back. The process document
   * is written last, so it stays as it was and the administrator saves again.
   */
  async execute(
    id: string,
    actor: Actor,
    rows: Array<BpmApplyRow>,
  ): Promise<Either<HTTPException, ApplyResult>> {
    const t = this.i18n.translator(actor.locale)
    const trail: ApplyTrail = {
      created: [],
      purgeable: [],
      methodsBefore: new Map(),
    }
    try {
      const result = await this.transaction.run(() =>
        this.applyRows(t, id, actor.id, rows, trail),
      )
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      logger.error({ err: error }, '[bpm-modeler > apply][error]')
      await this.undo(trail)
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_apply_error'),
          'BPM_APPLY_ERROR',
        ),
      )
    }
  }

  private async applyRows(
    t: Translate,
    id: string,
    actorUserId: string,
    rows: Array<BpmApplyRow>,
    trail: ApplyTrail,
  ): Promise<Either<HTTPException, ApplyResult>> {
    const { created } = trail
    const loaded = await this.loadParsed(t, actorUserId, id)
    if (loaded.isLeft()) return left(loaded.value)
    const { process, diagram } = loaded.value
    const parsedById = new Map(diagram.elements.map((e) => [e.id, e]))

    const storedElements: BpmElement[] = process.elements
    const elements = new Map<string, BpmElement>(
      storedElements.map((element) => [element.bpmnId, element]),
    )
    const result: ApplyResult = {
      elements: [],
      createdTables: [],
      touchedMethods: [],
    }
    const now = new Date()

    // The new element that takes over a vanished record also arrives as its own
    // row (`new`, with defaults). It is ignored: what rules is the
    // re-map row, which carries the old record's config.
    const remapTargets = new Set<string>()
    for (const row of rows) {
      if (row.remapTo && !row.remove) remapTargets.add(row.remapTo)
    }
    const isShadowed = (row: BpmApplyRow): boolean =>
      !row.remapTo && remapTargets.has(row.bpmnId)

    // 1. Removals and re-mappings: touch the records before any
    //    creation, because a `remapTo` may point to an element another
    //    row also handles.
    for (const row of rows) {
      const stored = elements.get(row.bpmnId)
      if (!stored) continue

      if (row.remove) {
        const dropped = await this.dropSnippet(
          t,
          stored,
          elements,
          actorUserId,
          trail,
        )
        if (dropped.isLeft()) return left(dropped.value)
        elements.delete(row.bpmnId)
        continue
      }

      if (row.remapTo && row.remapTo !== row.bpmnId) {
        const dropped = await this.dropSnippet(
          t,
          stored,
          elements,
          actorUserId,
          trail,
        )
        if (dropped.isLeft()) return left(dropped.value)
        elements.delete(row.bpmnId)
        stored.bpmnId = row.remapTo
        elements.set(row.remapTo, stored)
      }
    }

    // 2. userTasks: ensure a table.
    for (const row of rows) {
      if (row.remove || isShadowed(row)) continue
      const bpmnId = row.remapTo ?? row.bpmnId
      const element = parsedById.get(bpmnId)
      if (!element || element.type !== 'userTask') continue

      const stored = this.upsertElement(elements, element, row, now)
      if (!stored.enabled) continue

      const table = await this.resolveTable(
        t,
        row,
        stored,
        element,
        actorUserId,
      )
      if (table.isLeft()) return left(table.value)

      stored.config.tableId = String(table.value.table._id)
      stored.config.tableSlug = table.value.table.slug
      if (table.value.created) {
        trail.purgeable.push(table.value.table)
        created.push({
          _id: String(table.value.table._id),
          name: table.value.table.name,
          slug: table.value.table.slug,
        })
      }
    }

    // 3. Services, rules and gateways: code in the upstream userTask's table,
    // because the sandbox only sees the current document.
    for (const row of rows) {
      if (row.remove || isShadowed(row)) continue
      const bpmnId = row.remapTo ?? row.bpmnId
      const element = parsedById.get(bpmnId)
      if (!element || element.type === 'userTask') continue

      const stored = this.upsertElement(elements, element, row, now)
      const methodKey = METHOD_KEY_BY_TYPE[element.type]
      if (!methodKey) continue

      // "Criar" unchecked on an element that already had code: the block leaves the
      // method, otherwise turning off turns nothing off.
      if (!stored.enabled) {
        if (stored.methodKey) {
          const dropped = await this.dropSnippet(
            t,
            stored,
            elements,
            actorUserId,
            trail,
          )
          if (dropped.isLeft()) return left(dropped.value)
          stored.methodKey = null
        }
        continue
      }

      const sourceId = this.diagram.upstreamUserTask(diagram, element.id)
      const tableSlug = elements.get(sourceId ?? '')?.config.tableSlug
      if (!sourceId || !tableSlug) {
        return left(
          HTTPException.UnprocessableEntity(
            t({
              key: 'ext_core.bpm_source_table_missing',
              params: { value: element.name || element.id },
            }),
            'BPM_SOURCE_TABLE_MISSING',
          ),
        )
      }

      const written = await this.writeSnippet(
        t,
        tableSlug,
        methodKey,
        element,
        stored,
        actorUserId,
        trail,
      )
      if (written.isLeft()) return left(written.value)

      stored.config.sourceBpmnId = sourceId
      stored.methodKey = methodKey
      result.touchedMethods.push({ tableSlug, methodKey })
    }

    const list = [...elements.values()]
    await this.processes.saveElements(process.id, list)
    result.elements = list
    result.createdTables = created

    return right(result)
  }

  /** Creates or updates the element's record with what the row brought. */
  private upsertElement(
    elements: Map<string, BpmElement>,
    element: ParsedElement,
    row: BpmApplyRow,
    now: Date,
  ): BpmElement {
    let stored = elements.get(element.id)
    if (!stored) {
      stored = {
        bpmnId: element.id,
        type: element.type,
        name: element.name,
        enabled: true,
        config: {
          tableId: null,
          tableSlug: null,
          action: null,
          formSchema: null,
          kind: null,
          sourceBpmnId: null,
          dmnXml: null,
        },
        methodKey: null,
        mappedAt: null,
      }
      elements.set(element.id, stored)
    }

    stored.type = element.type
    stored.name = element.name
    stored.enabled = row.enabled ?? true
    stored.mappedAt = now
    if (row.config?.action) stored.config.action = row.config.action
    if (row.config?.kind) stored.config.kind = row.config.kind
    if (row.config?.formSchema !== undefined) {
      stored.config.formSchema = row.config.formSchema
    }
    if (row.config?.dmnXml !== undefined)
      stored.config.dmnXml = row.config.dmnXml

    return stored
  }

  /**
   * A userTask's table: the one chosen in the combobox, the one the record already
   * had, or a new one with the element's name.
   */
  private async resolveTable(
    t: Translate,
    row: BpmApplyRow,
    stored: BpmElement,
    element: ParsedElement,
    actorUserId: string,
  ): Promise<Result<{ table: Table; created: boolean }>> {
    const chosenId = row.config?.tableId ?? stored.config.tableId
    if (chosenId) {
      // The chosen table receives server code (`beforeSave`/
      // `afterSave`) from the downstream services. With only USE_BPM_MODELER, without
      // looking at the table, one could inject a script into anyone's table.
      const access = await this.permission.accessToTableId({
        tableId: chosenId,
        requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        userId: actorUserId,
        httpMethod: 'POST',
      })
      if (access.isRight())
        return right({ table: access.value, created: false })
      const denial = access.value
      // A table the actor cannot reach answers like a missing one
      // (`backend.md` §4.6, uniform 404).
      if (
        denial !== TABLE_ID_DENIAL.TABLE_NOT_FOUND &&
        denial !== TABLE_ID_DENIAL.TABLE_HIDDEN
      ) {
        return left(accessDenialException(t, denial))
      }
      return left(
        HTTPException.NotFound(
          t({
            key: 'ext_core.bpm_table_not_found',
            params: { value: element.name || element.id },
          }),
          'BPM_TABLE_NOT_FOUND',
        ),
      )
    }

    // Creating the table is what `POST /tables` does, and there the route requires
    // `CREATE_TABLE`. With only USE_BPM_MODELER, the apply created a table for whoever
    // cannot create any.
    const actor = await this.users.findActiveView(actorUserId)
    const access = await this.permission.authorize({
      userId: actorUserId,
      user: actor,
      // Without `userRole` checkTableAccess answers 401 to everyone.
      userRole: UserRoles.resolve(actor),
      requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
      httpMethod: 'POST',
    })
    if (!access.allowed) return left(accessDenialException(t, access.denial))

    const name = element.name || element.id
    const base = this.slugService.normalize(name)
    const slug = this.slugService.uniqueTableSlug(
      base,
      await this.tables.slugsStartingWith(base),
    )
    if (slug.isLeft()) {
      return left(
        // The sentence is born in SlugService, outside the catalog.
        HTTPException.UnprocessableEntity(
          t(I18nText.untranslated(slug.value.message)),
          'INVALID_TABLE_SLUG',
          { name: slug.value.message },
        ),
      )
    }

    // With a form drawn in form-js, the fields come from it; without one, only "Nome".
    let fields = this.codegen.fieldsFromFormSchema(this.formSchemaOf(stored))
    if (fields.length === 0) {
      fields = this.codegen.fieldsFromFormSchema(DEFAULT_FORM)
    }

    const refusal = TableEntity.provisionRefusal({ slug: slug.value, fields })
    if (refusal) return left(tableProvisionException(t, refusal))

    // The natives first, then the form fields; the store is compiled here:
    // without it the first row write finds an empty schema.
    const natives = await this.fields.openMany([...FIELD_NATIVE_LIST])
    const opened = await this.fields.openMany(fields)
    const table = await this.tables.open(
      TableEntity.opening({
        name,
        slug: slug.value,
        ownerId: actorUserId,
        style: TABLE_STYLE.LIST,
        natives,
        fields: opened,
        registeredGroup: await this.userGroups.findActiveIdBySlug(
          ROLE.REGISTERED,
        ),
      }),
    )
    await this.rowStores.sync(table)

    return right({
      table: { ...table, fields: [...natives, ...opened] },
      created: true,
    })
  }

  /** The form-js schema kept in the element, when it has the expected shape. */
  private formSchemaOf(stored: BpmElement): FormSchema {
    const schema = stored.config.formSchema
    if (!schema || typeof schema !== 'object') return {}
    if (!('components' in schema) || !Array.isArray(schema.components)) {
      return {}
    }
    return { components: schema.components }
  }

  /** The text field that identifies the record: the first non-native `TEXT_SHORT`. */
  private titleSlugOf(table: Table): string {
    const field = table.fields.find(
      (candidate) =>
        !candidate.native && candidate.type === FIELD_TYPE.TEXT_SHORT,
    )
    return field?.slug ?? 'nome'
  }

  /** The element's snippet, by type. A rule with DMN is compiled; without, a skeleton. */
  private async snippetFor(
    element: ParsedElement,
    stored: BpmElement,
    table: Table,
  ): Promise<string> {
    const name = element.name || element.id
    if (element.type === 'exclusiveGateway') {
      return this.codegen.gatewaySnippet(element)
    }
    if (element.type === 'businessRuleTask') {
      if (!stored.config.dmnXml) return this.codegen.businessRuleSnippet(name)
      try {
        const compiled = await this.codegen.compileDmn(
          stored.config.dmnXml,
          name,
        )
        return compiled.code
      } catch (error) {
        logger.error({ err: error }, '[bpm-modeler > dmn][error]')
        return `${this.codegen.businessRuleSnippet(name)}\n// DMN inválido: não foi possível compilar`
      }
    }
    return this.codegen.serviceSnippet(
      stored.config.kind ?? 'custom',
      name,
      this.titleSlugOf(table),
    )
  }

  private async writeSnippet(
    t: Translate,
    tableSlug: string,
    methodKey: BpmMethodKey,
    element: ParsedElement,
    stored: BpmElement,
    actorUserId: string,
    trail: ApplyTrail,
  ): Promise<Result<void>> {
    const table = await this.tables.activeDetailBySlug(tableSlug)
    if (!table) return left(this.tableGone(t, tableSlug))

    const code = this.codegen.upsertSnippet(
      table.methods[methodKey]?.code ?? '',
      element.id,
      await this.snippetFor(element, stored, table),
    )
    return this.saveMethod(t, table, methodKey, code, actorUserId, trail)
  }

  /**
   * Deletes the element's block in the source table's method, if there still is one.
   *
   * The source comes from the elements of **this** process. Before it was looked up in
   * the database by `elements.bpmnId`, without filtering the process: bpmn-js ids like
   * `Activity_1` repeat between diagrams, and the block left the table of
   * another process.
   */
  private async dropSnippet(
    t: Translate,
    stored: BpmElement,
    elements: Map<string, BpmElement>,
    actorUserId: string,
    trail: ApplyTrail,
  ): Promise<Result<void>> {
    if (!stored.methodKey || !stored.config.sourceBpmnId)
      return right(undefined)
    const tableSlug = elements.get(stored.config.sourceBpmnId)?.config.tableSlug
    if (!tableSlug) return right(undefined)

    const table = await this.tables.activeDetailBySlug(tableSlug)
    if (!table) return right(undefined)

    const code = this.codegen.removeSnippet(
      table.methods[stored.methodKey]?.code ?? '',
      stored.bpmnId,
    )
    return this.saveMethod(t, table, stored.methodKey, code, actorUserId, trail)
  }

  /**
   * Grava o metodo.
   *
   * Server-side scripts are the owner's or a privileged user's, as on
   * `PUT /tables/:slug` (F-007): UPDATE_TABLE by group binding is not enough.
   * The check runs here, on the table actually resolved at write time, because
   * the target comes from a stored slug that may now name another table, or a
   * table the actor lost access to.
   */
  private async saveMethod(
    t: Translate,
    table: Table,
    methodKey: BpmMethodKey,
    code: string,
    actorUserId: string,
    trail: ApplyTrail,
  ): Promise<Result<void>> {
    if (TableOwnership.ownerId(table) !== actorUserId) {
      const actor = await this.users.findActiveView(actorUserId)
      if (!(await this.userGroup.isPrivileged(actor))) {
        return left(
          HTTPException.Forbidden(
            t({
              key: 'ext_core.bpm_table_methods_forbidden',
              params: { name: table.name },
            }),
            'BPM_TABLE_METHODS_FORBIDDEN',
          ),
        )
      }
    }

    // The code as it was before this apply first touched the method: the undo
    // puts it back.
    const key = `${String(table._id)}:${methodKey}`
    if (!trail.methodsBefore.has(key)) {
      trail.methodsBefore.set(key, {
        table,
        methodKey,
        code: table.methods[methodKey]?.code ?? null,
      })
    }

    // Removed between the read and this write: same answer as when the
    // read itself misses it, and the Left undoes what was written before.
    if (!(await this.writeMethod(table, methodKey, code)))
      return left(this.tableGone(t, table.slug))
    return right(undefined)
  }

  /**
   * Undoes what a failed apply wrote: the methods of the tables it did not create
   * get their code back and the tables it created are purged. Best effort: a
   * failure here is logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: ApplyTrail): Promise<void> {
    const purged = new Set(trail.purgeable.map((table) => String(table._id)))
    try {
      for (const before of trail.methodsBefore.values()) {
        if (purged.has(String(before.table._id))) continue
        await this.writeMethod(before.table, before.methodKey, before.code)
      }
      for (const table of trail.purgeable) {
        await this.tablePurge.purge(table)
      }
    } catch (error) {
      logger.error({ err: error }, '[bpm-modeler > apply][undo] incompleto')
    }
  }

  private tableGone(t: Translate, tableSlug: string): HTTPException {
    return HTTPException.NotFound(
      t({ key: 'ext_core.bpm_task_table_not_found', params: { tableSlug } }),
      'BPM_TABLE_NOT_FOUND',
    )
  }

  private async writeMethod(
    table: Table,
    methodKey: BpmMethodKey,
    code: string | null,
  ): Promise<boolean> {
    const updated = await this.tables.writeMethodCode(
      table._id,
      methodKey,
      code,
    )
    if (!updated) return false
    await this.rowStores.sync(updated)
    return true
  }
}
