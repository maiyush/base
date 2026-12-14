import {
  left,
  right,
  TitleFields,
  TableSlug,
  RowValues,
} from '@lowcodejs/shared'
import type {
  Either,
  Table as Entity,
  Merge,
  WorkspaceTableUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import type {
  Table as TableAggregate,
  TableGroupOrder,
} from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  invalidTableSlugException,
  tableAccessException,
  tableNotFoundException,
  tableRenameException,
} from '#features/workspace/tables/_shared.table-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import GoogleDriveRowService from '#services/google-drive-row/google-drive-row.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Response = Either<HTTPException, Entity>

// The actor identity (the session `actor` plus `request.ownership`)
// used to authorize the owner change.
type Payload = Merge<
  WorkspaceTableUpdatePayload,
  Merge<WithActor, { actorIsOwner?: boolean }>
>

/**
 * What the write touched, for the undo: the table as it was read and its old
 * slug, set right before the first write of the references.
 */
type TableUpdateTrail = {
  before: TableAggregate | null
  oldSlug: string | null
}

@Service()
export default class WorkspaceTableUpdateUseCase {
  constructor(
    private readonly rowStores: RowRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly slugService: SlugService,
    private readonly users: UserRepository,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly rows: RowService,
    private readonly relationshipDefinitions: RelationshipDefinitionRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    private readonly googleDriveRow: GoogleDriveRowService,
  ) {}

  /**
   * The group fields screen saves the order through here: each field arrives as an id
   * or as its document.
   */
  private groupOrders(
    requested: NonNullable<Payload['groups']>,
  ): TableGroupOrder[] {
    return requested.map((group) => ({
      slug: group.slug,
      fields: group.fields.map(
        (item: unknown) => RowValues.refIdOf(item) ?? String(item),
      ),
    }))
  }

  /**
   * Edits the table and, on a rename, the references to its slug and the data
   * collection.
   *
   * Compensation (decision #69, Mongo without a transaction): writes the
   * references, then the table, and renames the collection last (it either
   * moves or stays); a `left` or a throw after the first write points the
   * references back to the old slug and saves the table as it was read
   * (`undo`). Without it the table kept the new slug over a collection that
   * still had the old name, and no row opened.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const trail: TableUpdateTrail = { before: null, oldSlug: null }
    try {
      const current = await this.tables.activeDetailBySlug(payload.routeSlug)
      const table = await this.tables.findActiveBySlug(payload.routeSlug)
      // The table as read, for the undo; the entity changes in place.
      const before = await this.tables.findActiveBySlug(payload.routeSlug)

      if (!current || !table || !before) return left(tableNotFoundException(t))

      // The Drive mapping points at fields of this table: a metadata aimed at a field that
      // cannot hold it (a date into a file, a link into a plain text) would fail on every insert.
      if (payload.googleDriveFields) {
        const incompatible = this.googleDriveRow.incompatible(
          current.fields,
          payload.googleDriveFields,
        )
        if (incompatible.length > 0) {
          return left(
            HTTPException.UnprocessableEntity(
              t('table.google_drive_mapping_incompatible'),
              'GOOGLE_DRIVE_MAPPING_INCOMPATIBLE',
              Object.fromEntries(
                incompatible.map((key) => [
                  `googleDriveFields.${key}`,
                  t('table.google_drive_mapping_incompatible'),
                ]),
              ),
            ),
          )
        }
      }

      // An owner change is only allowed to the current owner or to a privileged one
      // (MASTER/ADMINISTRATOR resolved through the group closure, not through the JWT
      // role, so one privileged through an additional/encompassed group also counts).
      // `members[].profile`, who opens the table (`permissions`) and the scripts
      // that run on the server (`methods`) follow the same rule: a member with
      // `UPDATE_TABLE` declared themselves `OWNER` and became the owner.
      const actor = await this.users.findActiveView(payload.actor.id)
      const actorIsPrivileged = await this.userGroup.isPrivileged(actor)

      const assigned = table.assignAccess({
        actorCanAssign: actorIsPrivileged || payload.actorIsOwner === true,
        owner: payload.owner,
        members: payload.members,
        permissions: payload.permissions,
        methods: payload.methods,
      })
      if (assigned.isLeft())
        return left(tableAccessException(t, assigned.value))

      const oldSlug = table.slug
      // The same derivation as create: an explicit slug wins, otherwise it comes from the name.
      const newSlug = this.slugService.normalize(payload.slug ?? payload.name)

      // `normalize` does not validate: `{"name":"___"}` comes out as an empty slug and the
      // table was born with `slug: ''`, which breaks every `/tables/:slug` route
      // from then on.
      // Rename to the slug of a static `/tables` route. Only on rename:
      // an old table that already has the slug stays editable.
      const slugError = TableSlug.error(newSlug, {
        checkReserved: newSlug !== oldSlug,
      })
      if (slugError) return left(invalidTableSlugException(t, slugError))

      const slugChanged = newSlug !== oldSlug

      // Check the uniqueness of the new slug. The trash table counts: its collection
      // still exists, and the rename blew up with 500. A long slug also must
      // not land on another table's Postgres identifier (`pgName` keeps a
      // 48-bit hash suffix).
      let slugTaken = false
      if (slugChanged)
        slugTaken =
          (await this.tables.slugInUse(newSlug)) ||
          (await this.tables.physicalNameTaken(newSlug, table.id))
      const renamed = table.rename(payload.name, newSlug, { slugTaken })
      if (renamed.isLeft()) return left(tableRenameException(t, renamed.value))

      table.edit({
        description: payload.description,
        logo: payload.logo,
        style: payload.style,
        fieldOrderList: payload.fieldOrderList,
        fieldOrderForm: payload.fieldOrderForm,
        fieldOrderFilter: payload.fieldOrderFilter,
        fieldOrderDetail: payload.fieldOrderDetail,
        order: payload.order,
        layoutFields: payload.layoutFields,
        googleDriveFields: payload.googleDriveFields,
        rowSlugFieldId: payload.rowSlugFieldId,
      })

      // The only thing the client changes in `groups` through this route is the
      // **order** of the fields of a group. Before, the body `groups` went whole
      // into the `$set`: with UPDATE_TABLE one could rewrite the `_schema` of
      // a group, swap its fields or delete groups.
      if (payload.groups)
        table.reorderGroupFields(this.groupOrders(payload.groups))

      // References and table: Postgres undoes them by the unit of work, Mongo
      // by `undo`.
      const written = await this.transaction.run<HTTPException, Entity>(
        async () => {
          trail.before = before
          if (slugChanged) trail.oldSlug = oldSlug
          // Update references in the RELATIONSHIP fields
          if (slugChanged) {
            await this.fields.followTableSlug(table.id, newSlug)
            // The relationship routes match a definition to the route table by
            // slug: left with the old one, the renamed table lost its own
            // relationships, and a new table that took the old slug passed every
            // relationship route guard on them.
            for (const side of ['source', 'target'] as const) {
              await this.relationshipDefinitions.repointTableSlug(
                side,
                table.id,
                newSlug,
              )
            }
          }

          const saved = await this.tables.save(table)
          // Removed between the read above and this write: same answer as when
          // the read itself misses it, and the Left rolls back the writes.
          if (!saved) return left(tableNotFoundException(t))

          // The data collection last: it only runs after every write that can
          // fail, and its failure undoes those above. In Postgres
          // `ALTER TABLE ... RENAME` goes in the `pg` transaction.
          if (slugChanged)
            await this.tableLifecycle.rename(oldSlug, newSlug, table.id)
          return right(saved)
        },
      )
      if (written.isLeft()) {
        await this.undo(trail)
        return left(written.value)
      }
      // Committed: what fails from here on (sync, slugs) keeps the edit.
      trail.before = null
      const updated = written.value

      await this.rowStores.sync(updated)

      // Changing the field that generates the friendly link (or the title, which is the
      // fallback) left the existing rows with the old or null slug, and the
      // link gave 404 until each one was saved again.
      const previousSlugField = TitleFields.rowSlugField({
        layoutFieldsTitle: current.layoutFields?.title,
        rowSlugFieldId: current.rowSlugFieldId,
        fields: current.fields ?? [],
      })
      const nextSlugField = TitleFields.rowSlugField({
        layoutFieldsTitle: updated.layoutFields?.title,
        rowSlugFieldId: updated.rowSlugFieldId,
        fields: updated.fields ?? [],
      })
      // A failure here does not undo the configuration: `show-by-slug` tries again
      // on the first link it does not find.
      if (previousSlugField?._id !== nextSlugField?._id) {
        try {
          await this.rows.regenerateSlugs(updated, nextSlugField?.slug ?? null)
        } catch (error) {
          logger.error(
            { err: error },
            '[workspace/tables > update][slug-regenerate][error]',
          )
        }
      }

      // Rebuild the tables that have a RELATIONSHIP pointing to this one
      if (slugChanged) {
        const pointingFieldIds = await this.fields.activeIdsPointingTo(table.id)

        if (pointingFieldIds.length > 0) {
          const relatedTables =
            await this.tables.listActiveHoldingFields(pointingFieldIds)

          for (const relatedTable of relatedTables) {
            await this.rowStores.sync(relatedTable)
          }
        }
      }

      return right(updated)
    } catch (error) {
      await this.undo(trail)
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_UPDATE_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes an edit that failed after its first write. Best effort: a failure
   * here is logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: TableUpdateTrail): Promise<void> {
    const { before, oldSlug } = trail
    if (!before) return
    try {
      if (oldSlug) {
        await this.fields.followTableSlug(before.id, oldSlug)
        for (const side of ['source', 'target'] as const) {
          await this.relationshipDefinitions.repointTableSlug(
            side,
            before.id,
            oldSlug,
          )
        }
      }
      await this.tables.save(before)
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/tables > update][undo] incompleto',
      )
    }
  }
}
