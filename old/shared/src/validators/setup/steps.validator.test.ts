import { describe, expect, it } from 'vitest'

import {
  SetupStepSubmitAdminValidator,
  SetupStepSubmitDatabaseValidator,
  SetupStepSubmitEmailValidator,
  SetupStepSubmitLogosValidator,
  SetupStepSubmitNameValidator,
  SetupStepSubmitStorageValidator,
} from './steps.validator.js'
import { validationOptions } from '../../validator.js'
import type { z } from '../../validator.js'

class Probe {
  /** The fields of a parse that failed; `[]` when it passed. */
  static fieldsOf(schema: z.ZodType, data: unknown): string[] {
    const result = schema.safeParse(data, validationOptions('pt-BR'))
    if (result.success) return []
    return result.error.issues.map((issue) => issue.path.join('.'))
  }
}

describe('setup validators', () => {
  it('SMTP: the empty form passes, the host drags the other four', () => {
    expect(
      Probe.fieldsOf(SetupStepSubmitEmailValidator, {
        EMAIL_PROVIDER_HOST: '',
        EMAIL_PROVIDER_PORT: null,
        EMAIL_PROVIDER_USER: '',
        EMAIL_PROVIDER_PASSWORD: '',
        EMAIL_PROVIDER_FROM: '',
      }),
    ).toEqual([])

    expect(
      Probe.fieldsOf(SetupStepSubmitEmailValidator, {
        EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      }),
    ).toEqual([
      'EMAIL_PROVIDER_PORT',
      'EMAIL_PROVIDER_USER',
      'EMAIL_PROVIDER_PASSWORD',
      'EMAIL_PROVIDER_FROM',
    ])
  })

  it('storage: the s3 driver requires endpoint, bucket and both keys', () => {
    expect(
      Probe.fieldsOf(SetupStepSubmitStorageValidator, { STORAGE_DRIVER: 's3' }),
    ).toEqual([
      'STORAGE_ENDPOINT',
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ])
    expect(
      Probe.fieldsOf(SetupStepSubmitStorageValidator, {
        STORAGE_DRIVER: 'local',
      }),
    ).toEqual([])
  })

  it('name and database accept only the known locale and driver', () => {
    expect(
      Probe.fieldsOf(SetupStepSubmitNameValidator, {
        SYSTEM_NAME: 'S',
        LOCALE: 'fr-fr',
      }),
    ).toEqual(['LOCALE'])
    expect(
      Probe.fieldsOf(SetupStepSubmitDatabaseValidator, {
        DATA_DRIVER: 'mysql',
      }),
    ).toEqual(['DATA_DRIVER'])
  })

  it('admin: different passwords fail on the confirmation field', () => {
    expect(
      Probe.fieldsOf(SetupStepSubmitAdminValidator, {
        name: 'A',
        email: 'a@b.com',
        password: 'Aa1@aaaa',
        confirmPassword: 'Bb2@bbbb',
      }),
    ).toEqual(['confirmPassword'])
  })

  it('logos: the empty logo passes and an executable scheme fails', () => {
    expect(
      Probe.fieldsOf(SetupStepSubmitLogosValidator, {
        LOGO_SMALL_URL: null,
        LOGO_LARGE_URL: 'javascript:alert(1)',
      }),
    ).toEqual(['LOGO_LARGE_URL'])
  })
})
