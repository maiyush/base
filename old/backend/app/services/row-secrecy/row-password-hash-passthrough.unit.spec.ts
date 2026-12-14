/// <reference types="vite/client" />
import { FIELD_FORMAT } from '@lowcodejs/shared'
import type { Field, RowPayloadEnvelope } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { PasswordContract } from '#services/password/password.contract'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import { provide } from '#tests/di-fixtures'

/**
 * `hashPasswords` skipped the value that "already looked like a hash"
 * (`$2a$`/`$2b$`), with the justification of not re-hashing a value coming
 * back from the database. No caller passes a database document — all seven pass
 * a request body, a CSV row or an imported file row —, and what the
 * value coming back from the database carries is the **mask**, not the hash.
 *
 * What the exception opened: whoever knew any bcrypt hash sent it in the
 * payload, it was stored as is, and the corresponding password started to
 * work without the writer knowing it.
 */
const BCRYPT_FROM_ELSEWHERE =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'

const PASSWORD_MASK = '••••••••'

/** Double: marks the value instead of spending a cost-12 bcrypt in the spec. */
class FakePassword extends PasswordContract {
  async hash(password: string): Promise<string> {
    return `hash(${password})`
  }

  async compare(): Promise<boolean> {
    return false
  }
}

const PASSWORDValue: Field = FieldFactory.makeTextShortField({
  slug: 'senha',
  format: FIELD_FORMAT.PASSWORD,
})

function makeService(): RowSecrecyService {
  return configureServiceTest({
    service: RowSecrecyService,
    mocks: [provide(PasswordContract, new FakePassword())],
  })
}

describe('RowSecrecyService.hashPasswords', () => {
  it('does not accept a bcrypt hash coming from the payload: hashes it like any text', async () => {
    const payload: RowPayloadEnvelope = { senha: BCRYPT_FROM_ELSEWHERE }

    await makeService().hashPasswords(payload, [PASSWORDValue])

    expect(payload.senha).not.toBe(BCRYPT_FROM_ELSEWHERE)
    expect(payload.senha).toBe(`hash(${BCRYPT_FROM_ELSEWHERE})`)
  })

  it('hashes the plain-text password, as always', async () => {
    const payload: RowPayloadEnvelope = { senha: 'Senha#Real2026' }

    await makeService().hashPasswords(payload, [PASSWORDValue])

    expect(payload.senha).toBe('hash(Senha#Real2026)')
  })

  it('the mask still means "did not change" and does not become a password', async () => {
    const payload: RowPayloadEnvelope = { senha: PASSWORD_MASK }

    await makeService().hashPasswords(payload, [PASSWORDValue])

    expect(payload.senha).toBe(PASSWORD_MASK)
  })

  it('an empty field and a non-PASSWORD field stay intact', async () => {
    const name = FieldFactory.makeTextShortField({ slug: 'nome' })
    const payload: RowPayloadEnvelope = { senha: '', nome: 'Fulano' }

    await makeService().hashPasswords(payload, [PASSWORDValue, name])

    expect(payload.senha).toBe('')
    expect(payload.nome).toBe('Fulano')
  })
})
