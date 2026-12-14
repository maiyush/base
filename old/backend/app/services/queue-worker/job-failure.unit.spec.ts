import {
  MATERIALIZATION_REFUSAL,
  RELATIONSHIP_REFUSAL,
  TABLE_ID_DENIAL,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import I18nService from '#services/i18n/i18n.service'
import { JobFailure } from '#services/queue-worker/queue-worker.service'

// The sentence in the base language: the spec checks the `code` and the translated sentence.
const t = new I18nService().translator('pt-BR')

/**
 * The worker publishes the job fact (`code` + i18n key), never an
 * `HTTPException` (DECISIONS #58), and an unknown error never leaks its raw
 * text (`backend.md` §5.5).
 */
describe('JobFailure', () => {
  it('an unknown error has no fact, so the worker falls back', () => {
    const raw = new Error(
      'connect ECONNREFUSED 10.0.0.5:27017 (relation "secret_table")',
    )

    expect(JobFailure.of(raw)).toBeNull()
    expect(JobFailure.of('boom')).toBeNull()
  })

  it('a job failure is its own fact', () => {
    const failure = new JobFailure('row.job_import_not_found', 'NOT_FOUND')

    expect(JobFailure.of(failure)).toBe(failure)
  })

  it('a driver write refusal becomes the code and phrase the route answers', () => {
    const fact = JobFailure.of(
      new WriteRefusalError({ kind: WRITE_REFUSAL.UNIQUE_VIOLATION }),
    )

    expect(fact?.code).toBe('ROW_UNIQUE_VIOLATION')
    expect(fact && t(fact.failure)).toBe('Já existe um registro com este valor')
  })

  it('an incompatible column keeps the field map', () => {
    const fact = JobFailure.of(
      new WriteRefusalError({
        kind: WRITE_REFUSAL.FIELD_TYPE_INCOMPATIBLE,
        column: 'idade',
      }),
    )

    expect(fact?.code).toBe('FIELD_TYPE_CHANGE_INCOMPATIBLE')
    expect(Object.keys(fact?.errors ?? {})).toEqual(['idade'])
  })

  it('a link refusal keeps its own code', () => {
    const fact = JobFailure.of(
      new WriteRefusalError({
        kind: WRITE_REFUSAL.RELATIONSHIP_LINK,
        refusal: RELATIONSHIP_REFUSAL.TARGET_MAX,
      }),
    )

    expect(fact?.code).toBe('RELATIONSHIP_TARGET_MAX')
  })

  it('field errors keep the phrases already written', () => {
    const fact = JobFailure.ofFieldErrors({ nome: 'Obrigatório' }, 'INVALID')

    expect(fact.code).toBe('INVALID')
    expect(t(fact.failure)).toBe('Obrigatório')
    expect(fact.errors && t(fact.errors['nome'] ?? 'common.passthrough')).toBe(
      'Obrigatório',
    )
  })

  it('a hidden or missing table answers TABLE_NOT_FOUND', () => {
    expect(JobFailure.ofTableIdDenial(TABLE_ID_DENIAL.TABLE_HIDDEN).code).toBe(
      'TABLE_NOT_FOUND',
    )
    expect(
      JobFailure.ofTableIdDenial(TABLE_ID_DENIAL.INSUFFICIENT_PERMISSIONS).code,
    ).toBe('INSUFFICIENT_PERMISSIONS')
  })

  it('a hidden relationship target answers like a missing one', () => {
    expect(
      JobFailure.ofMaterialization({ denied: TABLE_ID_DENIAL.TABLE_HIDDEN })
        .code,
    ).toBe('RELATIONSHIP_TARGET_NOT_FOUND')
    expect(
      JobFailure.ofMaterialization(MATERIALIZATION_REFUSAL.MIRROR_SLUG_UNSAFE)
        .code,
    ).toBe('INVALID_FIELD_SLUG')
  })

  it('an unsafe table slug names the reason', () => {
    const fact = JobFailure.ofTableProvision({
      code: 'INVALID_TABLE_SLUG',
      reason: 'curto',
    })

    expect(fact.code).toBe('INVALID_TABLE_SLUG')
    expect(fact.errors && t(fact.errors['slug'] ?? 'common.passthrough')).toBe(
      'curto',
    )
  })
})
