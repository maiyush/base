import {
  left,
  right,
  FieldPresets,
  FIELD_NATIVE_LIST,
  ROLE,
  TableSlug,
} from '@lowcodejs/shared'
import type { Either, Table as Entity } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { WriteRefusalError } from '#core/write-refusal'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableProvisionException } from '#features/_shared.table-refusal'
import {
  invalidTableSlugException,
  tableSlugTakenException,
} from '#features/workspace/tables/_shared.table-refusal'
import type { WorkspaceTableCreatePayload } from '#features/workspace/tables/tables.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, Entity>
type Payload = WorkspaceTableCreatePayload

@Service()
export default class WorkspaceTableCreateUseCase {
  constructor(
    private readonly slugService: SlugService,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly rows: RowRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    // The fields this request wrote before the table: dropped if the table loses the race.
    const written: string[] = []
    try {
      if (!payload.actor.id)
        return left(
          HTTPException.BadRequest(t('table.owner_required'), 'OWNER_REQUIRED'),
        )

      // The slug is derived here, and not in the validator: Zod transforms a field
      // and not an object, and normalizing a slug is a business rule. An explicit slug in the
      // body wins; without it, it comes from the name.
      const slug = this.slugService.normalize(payload.slug ?? payload.name)

      // `normalize` does not validate: `{"name":"___"}` comes out as an empty slug and the
      // table was born with `slug: ''`, which breaks every `/tables/:slug` route
      // from then on. Neither does the slug of a static `/tables` route.
      const slugError = TableSlug.error(slug, { checkReserved: true })
      if (slugError) return left(invalidTableSlugException(t, slugError))

      // The trash table counts: its collection still exists.
      if (await this.tables.slugInUse(slug))
        return left(tableSlugTakenException(t))

      // The default "Nome", without a width on the detail screen.
      const requested = [{ ...FieldPresets.nameField(), widthInDetail: null }]
      const refusal = TableEntity.provisionRefusal({ slug, fields: requested })
      if (refusal) return left(tableProvisionException(t, refusal))

      // The natives first, then the requested fields; the store is compiled here:
      // without it the first row write finds an empty schema.
      const natives = await this.fields.openMany([...FIELD_NATIVE_LIST])
      const fields = await this.fields.openMany(requested)
      written.push(...natives.map((field) => field._id))
      written.push(...fields.map((field) => field._id))
      const table = await this.tables.open(
        TableEntity.opening({
          name: payload.name,
          slug,
          ownerId: payload.actor.id,
          style: payload.style,
          logo: payload.logo,
          natives,
          fields,
          registeredGroup: await this.userGroups.findActiveIdBySlug(
            ROLE.REGISTERED,
          ),
        }),
      )
      await this.rows.sync(table)

      return right({ ...table, fields: [...natives, ...fields] })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      // Two simultaneous creates of one slug: the unique index refused the second.
      if (WriteRefusalError.isDuplicateKey(error)) {
        await this.fields.deleteMany(written)
        return left(tableSlugTakenException(t))
      }
      logger.error({ err: error }, '[workspace/tables > create][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_CREATE_ERROR',
        ),
      )
    }
  }
}
