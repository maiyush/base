import { TABLE_PERMISSION, ACCESS_DENIAL } from '@lowcodejs/shared'
import type { AccessDenial, Table, User, ValueOf } from '@lowcodejs/shared'
import { getInstanceByToken, Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { z } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

import type { RequestHook } from './authentication.middleware'

export type TableAccessOptions = {
  readonly requiredPermission: ValueOf<typeof TABLE_PERMISSION>
  /**
   * An action that also opens the route when the main one is denied. The case is the
   * search form: whoever can only create records (CREATE_ROW) needs to
   * read the table to build the form, without having VIEW_TABLE.
   */
  readonly orPermission?: ValueOf<typeof TABLE_PERMISSION>
  /**
   * An action that must also pass (AND, not OR): downloading CSV requires
   * `EXPORT_ROW_CSV` **and** `VIEW_ROW`. Both checks use the same table load
   * and the same hook, without registering the middleware twice.
   */
  readonly andPermission?: ValueOf<typeof TABLE_PERMISSION>
}

const ParamsValidator = z.object({
  slug: z.string().trim().max(255).optional(),
})

/**
 * Table access: parses the request and delegates the decision to
 * `PermissionService`. Populates `request.table` and `request.ownership`.
 */
@Service()
export class TableAccessMiddleware {
  constructor(
    private readonly tables: TableRepository,
    private readonly permissionService: PermissionService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  handle(options: TableAccessOptions): RequestHook {
    const { requiredPermission, orPermission, andPermission } = options

    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const parsed = ParamsValidator.safeParse(request.params)

      if (!parsed.success) {
        throw HTTPException.BadRequest(
          t('http.invalid_parameters'),
          'INVALID_PARAMETERS',
        )
      }

      const { slug } = parsed.data

      // A whitespace-only slug becomes empty after the trim, and the route with `:slug`
      // went on without a table until it blew a 500 in the use-case.
      const rawParams: unknown = request.params
      if (
        !slug &&
        typeof rawParams === 'object' &&
        rawParams !== null &&
        'slug' in rawParams
      ) {
        throw HTTPException.UnprocessableEntity(
          t('common.invalid_request'),
          'VALIDATION_ERROR',
          { slug: t('common.field_error_required') },
        )
      }

      // CREATE_TABLE has no table to look up.
      let table: Table | undefined = request.table ?? undefined

      if (
        slug &&
        requiredPermission !== TABLE_PERMISSION.CREATE_TABLE &&
        !table
      ) {
        const found = await this.tables.detailBySlug(slug)

        // The visitor gets the same 401 as the private table: the 404 only for them
        // was a slug existence oracle.
        if (!found && !request.actor) {
          throw HTTPException.Unauthorized(
            t('http.user_not_authenticated'),
            'AUTHENTICATION_REQUIRED',
          )
        }

        // The same answer as a table the actor cannot reach (`TABLE_HIDDEN`).
        if (!found)
          throw TableAccessMiddleware.denialException(
            t,
            ACCESS_DENIAL.TABLE_HIDDEN,
          )

        table = found
        request.table = table
      }

      let user: User | null = null
      if (request.actor) {
        user = await this.users.findActiveView(request.actor.id)
      }

      const accessInput = {
        table,
        userId: request.actor?.id,
        userRole: request.actor?.roles[0],
        user,
        requiredPermission,
        httpMethod: request.method,
      }

      // The public branch (a visitor without authentication on a public table) resolves
      // inside `authorize`.
      let result = await this.permissionService.authorize(accessInput)
      if (!result.allowed && orPermission) {
        result = await this.permissionService.authorize({
          ...accessInput,
          requiredPermission: orPermission,
        })
      }

      if (!result.allowed)
        throw TableAccessMiddleware.denialException(t, result.denial)

      let ownership = result.ownership
      if (andPermission) {
        const also = await this.permissionService.authorize({
          ...accessInput,
          requiredPermission: andPermission,
        })
        if (!also.allowed)
          throw TableAccessMiddleware.denialException(t, also.denial)
        // The most restrictive wins: "only yours" in either of the two.
        if (also.ownership) {
          ownership = {
            ...ownership,
            ...also.ownership,
            ownOnly:
              ownership?.ownOnly === true || also.ownership.ownOnly === true,
          }
        }
      }

      if (ownership) request.ownership = ownership
    }
  }

  /**
   * The denial of `PermissionService` as a response, in the middleware's own
   * table (DECISIONS #58): `openapi:generate` reads the literals from here
   * for each route that cites it.
   */
  private static denialException(
    t: Translate,
    denial: AccessDenial,
  ): HTTPException {
    const BY_DENIAL = {
      [ACCESS_DENIAL.UNAUTHENTICATED]: (): HTTPException =>
        HTTPException.Unauthorized(
          t('http.user_not_authenticated'),
          'AUTHENTICATION_REQUIRED',
        ),
      [ACCESS_DENIAL.NO_USER]: (): HTTPException =>
        HTTPException.Forbidden(t('common.user_not_found'), 'FORBIDDEN'),
      [ACCESS_DENIAL.USER_NOT_ACTIVE]: (): HTTPException =>
        HTTPException.Forbidden(t('http.user_not_active'), 'USER_NOT_ACTIVE'),
      [ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS]: (): HTTPException =>
        HTTPException.Forbidden(
          t('http.insufficient_permissions'),
          'INSUFFICIENT_PERMISSIONS',
        ),
      [ACCESS_DENIAL.TABLE_REQUIRED]: (): HTTPException =>
        HTTPException.BadRequest(t('http.table_required'), 'TABLE_REQUIRED'),
      // Same answer as the missing slug, so a stranger never learns the
      // table exists (`backend.md` §4.6).
      [ACCESS_DENIAL.TABLE_HIDDEN]: (): HTTPException =>
        HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
    } satisfies Record<AccessDenial, () => HTTPException>

    return BY_DENIAL[denial]()
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(options: TableAccessOptions): RequestHook {
    return getInstanceByToken(TableAccessMiddleware).handle(options)
  }
}
