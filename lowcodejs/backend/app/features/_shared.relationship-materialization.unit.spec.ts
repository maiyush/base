import { TABLE_ID_DENIAL, MATERIALIZATION_REFUSAL } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

import {
  relationshipBindException,
  relationshipMaterializeException,
  relationshipPreflightException,
  relationshipSyncException,
} from './_shared.relationship-materialization'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

describe('relationshipPreflightException', () => {
  it('answers a missing config with 400 RELATIONSHIP_CONFIG_MISSING', () => {
    expect(
      relationshipPreflightException(t, MATERIALIZATION_REFUSAL.CONFIG_MISSING),
    ).toMatchObject({ status: 400, code: 'RELATIONSHIP_CONFIG_MISSING' })
  })

  it('answers a missing target with 404 RELATIONSHIP_TARGET_NOT_FOUND', () => {
    expect(
      relationshipPreflightException(
        t,
        MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND,
      ),
    ).toMatchObject({ status: 404, code: 'RELATIONSHIP_TARGET_NOT_FOUND' })
  })

  it('answers a hidden target like a missing one', () => {
    expect(
      relationshipPreflightException(t, {
        denied: TABLE_ID_DENIAL.TABLE_HIDDEN,
      }),
    ).toMatchObject({ status: 404, code: 'RELATIONSHIP_TARGET_NOT_FOUND' })
  })

  it('answers a denied target with the access answer', () => {
    expect(
      relationshipPreflightException(t, {
        denied: TABLE_ID_DENIAL.INSUFFICIENT_PERMISSIONS,
      }),
    ).toMatchObject({ status: 403, code: 'INSUFFICIENT_PERMISSIONS' })
  })
})

describe('relationshipMaterializeException', () => {
  it('points a missing mirror slug at the slug field', () => {
    expect(
      relationshipMaterializeException(
        t,
        MATERIALIZATION_REFUSAL.MIRROR_SLUG_MISSING,
      ),
    ).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_SLUG',
      errors: { slug: 'Informe o slug do campo' },
    })
  })

  it('points an unsafe mirror slug at the slug field', () => {
    expect(
      relationshipMaterializeException(
        t,
        MATERIALIZATION_REFUSAL.MIRROR_SLUG_UNSAFE,
      ),
    ).toMatchObject({ status: 422, code: 'INVALID_FIELD_SLUG' })
  })

  it('falls back to the preflight answer', () => {
    expect(
      relationshipMaterializeException(
        t,
        MATERIALIZATION_REFUSAL.CONFIG_MISSING,
      ),
    ).toMatchObject({ status: 400, code: 'RELATIONSHIP_CONFIG_MISSING' })
  })
})

describe('relationshipSyncException', () => {
  it('answers a field not materialized yet with 400', () => {
    expect(
      relationshipSyncException(t, MATERIALIZATION_REFUSAL.NOT_MATERIALIZED),
    ).toMatchObject({ status: 400, code: 'RELATIONSHIP_NOT_MATERIALIZED' })
  })

  it('answers a missing definition with 404', () => {
    expect(
      relationshipSyncException(
        t,
        MATERIALIZATION_REFUSAL.DEFINITION_NOT_FOUND,
      ),
    ).toMatchObject({ status: 404, code: 'RELATIONSHIP_DEFINITION_NOT_FOUND' })
  })
})

describe('relationshipBindException', () => {
  it('answers a missing endpoint with 404', () => {
    expect(
      relationshipBindException(t, MATERIALIZATION_REFUSAL.ENDPOINT_NOT_FOUND),
    ).toMatchObject({ status: 404, code: 'RELATIONSHIP_ENDPOINT_NOT_FOUND' })
  })

  it('answers a hidden table like a missing endpoint', () => {
    expect(
      relationshipBindException(t, { denied: TABLE_ID_DENIAL.TABLE_HIDDEN }),
    ).toMatchObject({ status: 404, code: 'RELATIONSHIP_ENDPOINT_NOT_FOUND' })
  })

  it('answers a denied table with the access answer', () => {
    expect(
      relationshipBindException(t, {
        denied: TABLE_ID_DENIAL.INSUFFICIENT_PERMISSIONS,
      }),
    ).toMatchObject({ status: 403, code: 'INSUFFICIENT_PERMISSIONS' })
  })
})
