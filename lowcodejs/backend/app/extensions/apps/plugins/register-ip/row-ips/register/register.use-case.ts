import { isIP } from 'node:net'

import type { Actor } from '@lowcodejs/shared'
import { EXTENSION_TYPE, FIELD_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowParentWriteException } from '#extensions/apps/plugins/register-ip/row-ips/_shared.row-ip-refusal'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

// Fixed slug of the text field that receives the IP (plugin convention). A table
// that wants to record the IP creates that field and marks it as hidden.
const IP_FIELD_SLUG = 'ip'

type Payload = {
  readonly slug: string
  readonly rowId: string
  /** `request.ip`, resolved by the kernel's `trustProxy`. */
  readonly ip: string
  /** Who is writing. It is what the row guard evaluates. */
  readonly actor: Actor
  /** CONTRIBUTOR member (`UPDATE_ROW = OWN`): only the row they created. */
  readonly __ownOnly: boolean
}
type Response = Either<HTTPException, { ip: string }>

@Service()
export default class RegisterIpRowIpRegisterUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly extensions: ExtensionRepository,
    private readonly extensionState: ExtensionStateService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The controller read `x-forwarded-for` **unconditionally**, and the kernel
      // declared no trusted proxy at all: `curl -H 'X-Forwarded-For:
      // 8.8.8.8'` stored whatever IP the attacker wanted, in the field that exists
      // precisely as proof of origin. Now the kernel's `trustProxy`
      // decides.
      //
      // The format is still checked: with `TRUSTED_PROXIES` in hop mode,
      // `proxy-addr` returns the header token as it came, and a proxy that does not
      // sanitize the header lets through text that is not an address.
      if (!isIP(payload.ip)) {
        return left(
          HTTPException.BadRequest(
            t('ext_apps.client_ip_unresolved'),
            'CLIENT_IP_UNRESOLVED',
          ),
        )
      }

      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      // `ExtensionActive` only says the plugin is on in the workspace; the table
      // must also be in its scope.
      if (!(await this.inScope(table._id))) {
        return left(
          HTTPException.Forbidden(
            t('ext_apps.register_ip_table_not_in_scope'),
            'EXTENSION_NOT_IN_TABLE_SCOPE',
          ),
        )
      }

      // Requires a (non-native) text field with the agreed slug. Without it,
      // there is nowhere to store; a clear error instead of silently storing elsewhere.
      // Type and trash count too: the IP ended up in a DATE field or in a
      // deleted field, and the 200 said it had worked.
      const ipField = table.fields.find(
        (field) =>
          field.slug === IP_FIELD_SLUG &&
          !field.native &&
          !field.trashed &&
          field.type === FIELD_TYPE.TEXT_SHORT,
      )

      if (!ipField) {
        return left(
          HTTPException.BadRequest(
            t('ext_apps.ip_field_not_found'),
            'IP_FIELD_NOT_FOUND',
          ),
        )
      }

      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: payload.rowId,
        actorUserId: payload.actor.id,
      })

      if (readable.isLeft()) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }
      const current = readable.value

      // The middleware lets a CONTRIBUTOR member through with `ownOnly`; the
      // own-row rule lives in RowEditService, which this raw write skips.
      if (
        payload.__ownOnly &&
        !this.rowAccessGuard.ownsRow(current, payload.actor.id)
      ) {
        return left(
          HTTPException.Forbidden(t('common.own_row_only'), 'OWN_ROW_ONLY'),
        )
      }

      // `rowService.update` is a raw write: it does not go through
      // `composeWriteDecision`, so the plugin wrote to a row the guard
      // would deny. The table's `UPDATE_ROW` was already checked by the middleware, but
      // the **per-row** guard lives one layer below and does not run on its own.
      const denied = await this.rowAccessGuard.assertCanWriteParentRow({
        table,
        row: current,
        actorUserId: payload.actor.id,
        operation: 'update',
      })
      if (denied) return left(rowParentWriteException(t, denied))

      // Direct write to the row: works around the hidden-field discard of the core's
      // create/update use-case (which only runs on that path).
      const updated = await this.rowService.update({
        table,
        _id: payload.rowId,
        data: { [IP_FIELD_SLUG]: payload.ip },
      })

      if (!updated) {
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      }

      return right({ ip: payload.ip })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[plugins > register-ip][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'REGISTER_IP_ERROR',
        ),
      )
    }
  }

  private async inScope(tableId: string): Promise<boolean> {
    const catalog = await this.extensions.findLiveByKey({
      pkg: 'apps',
      type: EXTENSION_TYPE.PLUGIN,
      extensionId: 'register-ip',
    })
    if (!catalog) return false
    const extension = await this.extensionState.mergeOne(catalog)
    return this.extensionState.coversTable(extension, String(tableId))
  }
}
