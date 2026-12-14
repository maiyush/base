import type {
  Field,
  GroupConfiguration,
  Row,
  Table,
  RowFieldGroupItem,
  RowPayload,
  RowWriteDocument,
  User,
  QueryFilter,
  ValueOf,
} from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TitleFields,
  RowValues,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ObjectIds } from '#repositories/shared/object-id'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import FieldValidationService from '#services/field-validation/field-validation.service'
import type { FieldValidationOptions } from '#services/field-validation/field-validation.service'
import PermissionService from '#services/permission/permission.service'
import RowService, { ROW_NATIVE_KEYS } from '#services/row/row.service'
import type { RowValidationErrors } from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { ScriptExecutionContract } from '#services/script-execution/script-execution.contract'
import type {
  ScriptDocument,
  ScriptDocumentValue,
  UserAction,
} from '#services/script-execution/script-execution.contract'
import SlugService from '#services/slug/slug.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceService from '#services/workspace/workspace.service'

/** Ids a write adds to one field, and where the field lives in the row. */
type RefAddition = {
  readonly slug: string
  readonly path: string
  readonly ids: string[]
}

/** The rows the actor reads: none, or those under the listing's cut. */
type ReadScope =
  | { readonly readable: false }
  | { readonly readable: true; readonly guard: QueryFilter | undefined }

export type RowBeforeSaveInput = {
  readonly table: Table
  /** The table `beforeSave` script (the caller already checked it exists). */
  readonly code: string
  /**
   * The document the script sees. On create it is the write document; on
   * update it is `{ ...row lida, ...corpo }`, with USER fields that may arrive
   * populated (`{ _id }`).
   */
  readonly source: ScriptDocument
  /** Where what the script changed is rewritten (never native nor USER/group). */
  readonly target: RowWriteDocument
  /** The row before the edit; `null` on create. */
  readonly previous: Row | null
  readonly actorUserId?: string
  readonly isNew: boolean
}

/**
 * The write path common to row create and update: what the two
 * use-cases repeated block by block (filling with the logged user, the
 * two validation passes, the shared slug and the `beforeSave` script).
 * Not to be confused with `ScriptExecutionContract.rowHooks`, the definition of
 * the `pre('save')` hook field: it sends more keys to the script, and unifying
 * would change what it sees.
 */
@Service()
export default class RowWriteService {
  constructor(
    private readonly rowService: RowService,
    private readonly fieldValidation: FieldValidationService,
    private readonly scriptExecution: ScriptExecutionContract,
    private readonly slugService: SlugService,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly workspace: WorkspaceService,
    private readonly storages: StorageRepository,
    private readonly permission: PermissionService,
    private readonly rowAccessGuard: RowAccessGuardService,
  ) {}

  /**
   * USER fields with `fillWithCurrentUserWhenEmpty` and USER_GROUP with
   * `fillWithCurrentUserGroupsWhenEmpty`: writes the logged user (or their
   * groups) when no id comes in the payload (absent, null, '' or [] -- a string
   * of only spaces does not count as empty). Mutates the body. Runs before validation,
   * so a required field with the flag passes.
   */
  async applyUserSelfFill(
    body: RowPayload,
    fields: Field[],
    actorUserId: string | undefined,
  ): Promise<void> {
    if (!actorUserId) return

    const userTargets: Field[] = []
    const groupTargets: Field[] = []

    for (const field of fields) {
      const value = body[field.slug]
      if (!RowValues.isEmpty(value)) continue

      if (field.type === FIELD_TYPE.USER && field.fillWithCurrentUserWhenEmpty)
        userTargets.push(field)

      if (
        field.type === FIELD_TYPE.USER_GROUP &&
        field.fillWithCurrentUserGroupsWhenEmpty
      )
        groupTargets.push(field)
    }

    for (const field of userTargets) body[field.slug] = [actorUserId]

    // The query only happens if some group field asks for the filling.
    if (groupTargets.length === 0) return

    const groupIds = await this.userGroup.directGroupIdsOf(actorUserId)
    if (groupIds.length === 0) return

    for (const field of groupTargets) body[field.slug] = groupIds
  }

  /**
   * The two validation passes: the structural one (`validatePayload`, synchronous)
   * and, only if it passes, the configured rules one (queries the database). Returns
   * the field -> message map of the first one that fails, or `null`. The 422
   * VALIDATION_ERROR stays in the use-case: it is from there that the OpenAPI generator reads the
   * route errors. `fields` is the enforced cut; with `options` (partial
   * update) both skip what did not come and uniqueness ignores the row itself.
   */
  async validateWrite(
    body: RowPayload,
    table: Table,
    fields: Field[],
    options?: FieldValidationOptions,
  ): Promise<RowValidationErrors | null> {
    const errors = await this.rowService.validatePayload(
      body,
      fields,
      table.groups,
      {
        skipMissing: options?.skipMissing ?? false,
        locale: options?.locale,
      },
    )
    if (errors) return errors

    // Configured rules pass (single layer). Async because rules like
    // IS_UNIQUE/EMAIL_EXISTS query the database.
    return this.fieldValidation.validate(body, { ...table, fields }, options)
  }

  /**
   * USER values the actor may not set: inside a workspace, an id that is not
   * already in `current` (the row or item being edited) must belong to a
   * member of it. The row response populates USER refs with name and e-mail
   * from the installation-wide accounts, so any account id written here
   * disclosed accounts of other tenants. Ids already stored stay (an
   * ex-member keeps showing on the rows that had it). Covers the top-level
   * USER fields and the USER subfields of FIELD_GROUP items in `payload`.
   * Field -> message, or `null`.
   */
  async foreignUsers(input: {
    readonly payload: RowPayload | RowFieldGroupItem
    readonly fields: Field[]
    readonly groups?: GroupConfiguration[]
    readonly current?: object | null
  }): Promise<RowValidationErrors | null> {
    const added = this.addedRefs(input, FIELD_TYPE.USER)
    if (added.every((entry) => entry.ids.length === 0)) return null

    const members = await this.workspace.currentPlaneMemberIds()
    if (!members) return null
    const allowed = new Set(members)

    const errors: RowValidationErrors = {}
    for (const entry of added) {
      if (entry.ids.some((id) => !allowed.has(id)))
        errors[entry.slug] = 'Usuário não é membro deste ambiente'
    }
    if (Object.keys(errors).length === 0) return null
    return errors
  }

  /**
   * FILE values the actor may not set. The row response signs a
   * download URL for every Storage it references, so any Storage id written
   * here handed out someone else's file. A Storage id that is not already in
   * `current` (the row or item being edited) is accepted only when it is the
   * actor's own finished upload, or when a row of the same table that the
   * actor can read (VIEW_ROW plus the row guards) already holds it in the
   * same field: that is what keeps the kanban "Duplicar" working, which
   * re-sends the attachments other people uploaded to the card. Covers the
   * top-level FILE fields and the FILE subfields of FIELD_GROUP items;
   * `groupFieldSlug` says `payload` is one item of that FIELD_GROUP field.
   * Field -> message, or `null`.
   */
  async foreignFiles(input: {
    readonly table: Table
    readonly payload: RowPayload | RowFieldGroupItem
    readonly fields: Field[]
    readonly groups?: GroupConfiguration[]
    readonly current?: object | null
    readonly actorUserId?: string
    readonly groupFieldSlug?: string
  }): Promise<RowValidationErrors | null> {
    const added = this.addedRefs(input, FIELD_TYPE.FILE)
    const pending = [...new Set(added.flatMap((entry) => entry.ids))]
    if (pending.length === 0) return null

    let owned = new Set<string>()
    if (input.actorUserId)
      owned = await this.storages.uploadedOwnedIds(pending, input.actorUserId)

    // The read cut is resolved once, and only when an id is not the actor's.
    let scope: ReadScope | null = null
    const errors: RowValidationErrors = {}
    for (const entry of added) {
      for (const id of entry.ids) {
        if (owned.has(id)) continue
        if (!scope) scope = await this.readScope(input.table, input.actorUserId)
        const readable = await this.isReadableReference(
          input.table,
          scope,
          entry.path,
          id,
        )
        if (readable) continue
        errors[entry.slug] = 'Arquivo não encontrado ou sem acesso'
        break
      }
    }
    if (Object.keys(errors).length === 0) return null
    return errors
  }

  /**
   * The rows of `table` the actor reads, as the listing cuts them: none
   * without VIEW_ROW, else the row guards and the private forum channel.
   */
  private async readScope(
    table: Table,
    actorUserId: string | undefined,
  ): Promise<ReadScope> {
    const access = await this.permission.ownOnlyFor(
      table,
      actorUserId,
      TABLE_PERMISSION.VIEW_ROW,
    )
    if (access.isLeft()) return { readable: false }
    const guard = await this.rowAccessGuard.composeVisibleListQuery({
      table,
      actorUserId,
    })
    return { readable: true, guard }
  }

  /** A live row the actor reads already holds `storageId` at `path`. */
  private async isReadableReference(
    table: Table,
    scope: ReadScope,
    path: string,
    storageId: string,
  ): Promise<boolean> {
    if (!scope.readable) return false
    let query: QueryFilter = { [path]: storageId }
    if (scope.guard) query = { $and: [scope.guard, query] }
    const row = await this.rowService.findOne({
      table,
      query,
      populate: false,
    })
    return row !== null
  }

  /**
   * The ids of `type` that `payload` adds over `current`, per field: the
   * top-level fields of that type and the subfields of that type inside the
   * FIELD_GROUP items. `slug` is the field the error goes to; `path` is where
   * the value lives in the row (`groupFieldSlug` prefixes it when `payload`
   * is one group item).
   */
  private addedRefs(
    input: {
      readonly payload: RowPayload | RowFieldGroupItem
      readonly fields: Field[]
      readonly groups?: GroupConfiguration[]
      readonly current?: object | null
      readonly groupFieldSlug?: string
    },
    type: ValueOf<typeof FIELD_TYPE>,
  ): RefAddition[] {
    let prefix = ''
    if (input.groupFieldSlug) prefix = `${input.groupFieldSlug}.`

    const added: RefAddition[] = []
    for (const field of input.fields) {
      if (field.type === type) {
        const known = new Set(
          this.refIds(Reflect.get(Object(input.current), field.slug)),
        )
        const fresh = this.refIds(Reflect.get(input.payload, field.slug))
        added.push({
          slug: field.slug,
          path: prefix.concat(field.slug),
          ids: fresh.filter((id) => !known.has(id)),
        })
      }

      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const groupSlug = field.group?.slug ?? field.slug
      const group = input.groups?.find((entry) => entry.slug === groupSlug)
      const items = this.items(Reflect.get(input.payload, field.slug))
      const currentItems = this.items(
        Reflect.get(Object(input.current), field.slug),
      )
      for (const subfield of group?.fields ?? []) {
        if (subfield.type !== type) continue
        const known = new Set(
          currentItems.flatMap((item) =>
            this.refIds(Reflect.get(item, subfield.slug)),
          ),
        )
        const fresh = items.flatMap((item) =>
          this.refIds(Reflect.get(item, subfield.slug)),
        )
        added.push({
          slug: field.slug,
          path: `${field.slug}.${subfield.slug}`,
          ids: fresh.filter((id) => !known.has(id)),
        })
      }
    }
    return added
  }

  /** Ids of a USER or FILE value: one ref or a list, raw or populated. */
  private refIds(value: unknown): string[] {
    return RowValues.itemsOf(value).flatMap((item) => {
      const id = ObjectIds.idOfOrNull(item)
      if (!id) return []
      return [id]
    })
  }

  /** The object items of a FIELD_GROUP value. */
  private items(value: unknown): object[] {
    return RowValues.objectItems(value)
  }

  /**
   * The `sharedRowSlug` from the table slug field (`TitleFields.rowSlugField`),
   * unique among the rows. `excludeId` is the row itself on update.
   */
  async assignSharedSlug(
    body: RowPayload,
    table: Table,
    excludeId?: string,
  ): Promise<void> {
    // Without `rowSlugFieldId`, the title field takes over -- it is what makes the friendly
    // link exist without extra configuration. `TitleFields.rowSlugField` keeps the
    // order (explicit first) and the reason there is no implicit step.
    const slugField = TitleFields.rowSlugField({
      layoutFieldsTitle: table.layoutFields?.title,
      rowSlugFieldId: table.rowSlugFieldId,
      fields: table.fields ?? [],
    })
    if (!slugField || !body[slugField.slug]) return

    const existing = await this.rowService.listSlugs(table, excludeId)
    body.sharedRowSlug = this.slugService.unique(
      this.slugService.sourceText(body[slugField.slug]),
      existing,
    )
  }

  /**
   * Runs the table `beforeSave` with the USER fields resolved to
   * `{ _id, name, email }` and rewrites into `target` what the script changed.
   */
  async runBeforeSave(input: RowBeforeSaveInput): Promise<void> {
    const { table, source, target, isNew } = input

    const fieldDefs = table.fields.map((f) => ({
      slug: f.slug,
      type: f.type,
      name: f.name,
      dropdown: f.dropdown,
    }))

    const userFieldSlugs = table.fields
      .filter((f) => f.type === FIELD_TYPE.USER)
      .map((f) => f.slug)

    // Resolves the USER fields to the NEW values (objects with email): the
    // script sees the current assignees. None of this goes back to `target`
    // (loop below), so it only affects the script view. On update the ids may
    // come populated (`{ _id }`) from the read row; on create only text counts.
    const lenient = !isNew
    const scriptDoc = { ...source }

    const allUserIds: string[] = []
    for (const slug of userFieldSlugs) {
      allUserIds.push(...this.userIdsOf(source[slug], lenient))
    }

    if (allUserIds.length > 0) {
      const users = await this.users.listActiveViews(allUserIds)
      const userMap = new Map(users.map((u) => [u._id.toString(), u]))

      for (const slug of userFieldSlugs) {
        this.resolveUsers(scriptDoc, slug, source[slug], userMap, lenient)
      }
    }

    let userAction: UserAction = 'editar_registro'
    if (isNew) userAction = 'novo_registro'

    const result = await this.scriptExecution.execute({
      code: input.code,
      doc: scriptDoc,
      tableSlug: table.slug,
      fields: fieldDefs,
      context: {
        userAction,
        executionMoment: 'antes_salvar',
        // The authenticated actor, not `body.creator`: the script read from the body an
        // id chosen by the client and treated it as the user of the execution.
        userId: input.actorUserId,
        isNew,
        viaSaveHook: false,
        previous: input.previous,
        tableInfo: {
          _id: table._id?.toString() ?? '',
          name: table.name,
          slug: table.slug,
        },
      },
    })

    if (result.logs.length > 0) {
      logger.info(
        { detail: result.logs.join('\n') },
        `[beforeSave][${table.slug}] logs:`,
      )
    }

    if (!result.success) {
      logger.error(
        { detail: result.error?.message },
        `[beforeSave][${table.slug}] error:`,
      )
    }

    // `RowValues.toWriteValue` flattens an array of objects into an array of ids -- which is right
    // for USER/FILE/RELATIONSHIP, and **destroys** a FIELD_GROUP, whose items
    // are whole subdocuments. On update `scriptDoc` is `{...row lida,
    // ...payload}`, so the loop went through every group of the row on every edit:
    // the old items became id strings and the new item, still without `_id`,
    // was discarded. The value the client sent is already in `target`.
    const preservedSlugs = new Set(userFieldSlugs)
    for (const field of table.fields) {
      if (field.type === FIELD_TYPE.FIELD_GROUP) preservedSlugs.add(field.slug)
    }

    // A native never comes back from the script. The real guard is in the
    // sandbox `field.set` -- it is the only point common to this path and to the
    // `pre('save')` hook --, and this one here is the second line.
    for (const key of Object.keys(scriptDoc)) {
      if (preservedSlugs.has(key)) continue
      if (ROW_NATIVE_KEYS.some((native) => native === key)) continue
      target[key] = RowValues.toWriteValue(scriptDoc[key])
    }
  }

  /** The id of a USER item on update: text, or the populated `_id`. */
  private extractId(value: unknown): string {
    return ObjectIds.idOfOrNull(value) ?? ''
  }

  private userIdsOf(
    value: ScriptDocumentValue | undefined,
    lenient: boolean,
  ): string[] {
    if (lenient) {
      return RowValues.itemsOf(value ?? null)
        .map((item) => this.extractId(item))
        .filter(Boolean)
    }

    const single = RowValues.nonEmptyText(value)
    if (single) return [single]
    return RowValues.textItems(value)
  }

  /** Swaps in `scriptDoc[slug]` the ids for the users found. */
  private resolveUsers(
    scriptDoc: ScriptDocument,
    slug: string,
    value: ScriptDocumentValue | undefined,
    userMap: Map<string, User>,
    lenient: boolean,
  ): void {
    if (RowValues.isList(value)) {
      scriptDoc[slug] = value.map((item) => {
        // On creation only the text id counts, as in `userIdsOf`.
        let id = RowValues.textOrNull(item) ?? ''
        if (lenient) id = this.extractId(item)
        return userMap.get(id) ?? item
      })
      return
    }

    let user: User | undefined
    if (lenient) user = userMap.get(this.extractId(value ?? null))
    else user = userMap.get(RowValues.textOrNull(value) ?? '')
    if (user) scriptDoc[slug] = user
  }
}
