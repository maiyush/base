/// <reference types="vite/client" />
import type { RowPayload } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import FieldValidationService from '#services/field-validation/field-validation.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowBulkWriteService from '#services/row-bulk-write/row-bulk-write.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import { guardContext } from '#tests/row-access-guard-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

/**
 * There was one creation path per importer -- CSV, file batch,
 * spreadsheet and the relation resolver --, and each applied a different subset
 * of the guards. All did the payload shape and the sanitization;
 * **none** called `composeWriteDecision`, and **none** ran the validation rules
 * configured on the table.
 *
 * In practice: a row guard that denied writing was respected by the screen and
 * ignored by the file, and an `IS_UNIQUE` field accepted a duplicate coming from the
 * CSV. These cases pin the order and the two outcomes.
 */

const FIELD = FieldFactory.makeTextShortField({
  slug: 'titulo',
  name: 'Titulo',
})

// The double carries only what the service reads; building a whole `Table`
// would bury the decision under dozens of fields that do not take part in it.
const TABLE = TableFactory.makeTable({
  _id: '68b0000000000000000000aa',
  name: 'Clientes',
  slug: 'clientes',
  fields: [FIELD],
  groups: [],
})

const CONTEXT = guardContext()

/**
 * The doubles are **partial objects**, not classes extending the contract:
 * `RowAccessGuardService` has eight methods and `RowService`
 * nineteen, and implementing all of them to exercise one would bury the decision. The
 * `provide` delivers the value through a Proxy, so what the service does not call does not
 * need to exist.
 */
const denyingGuard = {
  async composeWriteDecision(): Promise<{ decision: 'deny'; reason: string }> {
    return { decision: 'deny', reason: 'Fora da sua janela' }
  },
  async composeSanitize(
    _tableId: string,
    payload: RowPayload,
  ): Promise<RowPayload> {
    return payload
  },
}

const allowingGuard = {
  async composeWriteDecision(): Promise<{ decision: 'allow' }> {
    return { decision: 'allow' }
  },
  /** Sanitize exists to force a value: here it stamps the visibility. */
  async composeSanitize(
    _tableId: string,
    payload: RowPayload,
  ): Promise<RowPayload> {
    return { ...payload, visibilidade: 'restrita' }
  },
}

const shapeAcceptingRow = {
  validatePayload(): Promise<null> {
    return Promise.resolve(null)
  },
}

const withoutFieldRule = {
  async validate(): Promise<null> {
    return null
  },
}

const refusingRule = {
  async validate(): Promise<Record<string, string>> {
    return { titulo: 'Já existe um registro com este valor' }
  },
}

const noopSecrecy = {
  async hashPasswords(): Promise<void> {},
}

function build(guard: object, validation: object): RowBulkWriteService {
  return configureServiceTest({
    service: RowBulkWriteService,
    mocks: [
      provide(RowAccessGuardService, guard),
      provide(FieldVisibilityService, stubFieldVisibility()),
      provide(FieldValidationService, validation),
      provide(RowService, shapeAcceptingRow),
      provide(RowSecrecyService, noopSecrecy),
      // Only `sharedRowSlug` uses it, and these tables have no slug field.
      provide(SlugService, {}),
    ],
  })
}

describe('RowBulkWriteService.prepareCreate', () => {
  it('refuses the row when the row guard denies the write', async () => {
    const serviceValue = build(denyingGuard, withoutFieldRule)

    const outcome = await serviceValue.prepareCreate({
      table: TABLE,
      data: { titulo: 'Acme' },
      actorUserId: 'u1',
      context: CONTEXT,
      locale: 'pt-BR',
    })

    expect(outcome.ok).toBe(false)
    if (outcome.ok || outcome.kind !== 'denied')
      throw new Error('esperava denied')
    expect(outcome.message).toBe('Fora da sua janela')
  })

  it('refuses the row when the table configured rule fails', async () => {
    const serviceItem = build(allowingGuard, refusingRule)

    const outcomeValue = await serviceItem.prepareCreate({
      table: TABLE,
      data: { titulo: 'Acme' },
      actorUserId: 'u1',
      context: CONTEXT,
      locale: 'pt-BR',
    })

    expect(outcomeValue.ok).toBe(false)
    if (outcomeValue.ok || outcomeValue.kind !== 'invalid')
      throw new Error('esperava invalid')
    expect(outcomeValue.errors).toEqual({
      titulo: 'Já existe um registro com este valor',
    })
  })

  it('returns the already sanitized payload when the row passes', async () => {
    const serviceEntry = build(allowingGuard, withoutFieldRule)

    const outcomeItem = await serviceEntry.prepareCreate({
      table: TABLE,
      data: { titulo: 'Acme' },
      actorUserId: 'u1',
      context: CONTEXT,
      locale: 'pt-BR',
    })

    expect(outcomeItem.ok).toBe(true)
    if (!outcomeItem.ok) return
    // The sanitization stamps, and the stamp has to reach the writer: without
    // it, a visibility column in the file went in raw.
    expect(outcomeItem.data.visibilidade).toBe('restrita')
    expect(outcomeItem.data.titulo).toBe('Acme')
  })

  it('denies before validating: a denying guard does not spend the field rule', async () => {
    let rodou = false
    const ruleThatMustNotRun = {
      async validate(): Promise<null> {
        rodou = true
        return null
      },
    }

    const serviceRef = build(denyingGuard, ruleThatMustNotRun)
    await serviceRef.prepareCreate({
      table: TABLE,
      data: { titulo: 'Acme' },
      actorUserId: 'u1',
      context: CONTEXT,
      locale: 'pt-BR',
    })

    // Order matters: `IS_UNIQUE` queries the database, and querying per row of
    // a file the actor could not even write is work and attack surface.
    expect(rodou).toBe(false)
  })
})
