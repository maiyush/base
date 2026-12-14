import { AUDIT_LOG_ACTIONS_DEFAULT } from '@lowcodejs/shared'
import type { Setting as SettingRecord } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { Setting } from './setting.entity'

/** A stored document with the definition defaults. */
const STORED: SettingRecord = {
  SYSTEM_NAME: 'LowCodeJs',
  SYSTEM_DESCRIPTION: 'Plataforma',
  LOCALE: 'pt-br',
  STORAGE_DRIVER: 'local',
  STORAGE_REGION: 'us-east-1',
  FILE_UPLOAD_MAX_SIZE: 10485760,
  FILE_UPLOAD_ACCEPTED: 'jpg;jpeg;png;pdf',
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
  PAGINATION_PER_PAGE: 20,
  MODEL_CLONE_TABLES: [],
  EMAIL_PROVIDER_HOST: null,
  EMAIL_PROVIDER_PORT: null,
  EMAIL_PROVIDER_USER: null,
  EMAIL_PROVIDER_PASSWORD: null,
  EMAIL_PROVIDER_FROM: null,
  OPENAI_API_KEY: null,
  AI_ASSISTANT_ENABLED: false,
  CHAT_HISTORY_ENABLED: false,
  AUDIT_LOG_ACTIONS: [...AUDIT_LOG_ACTIONS_DEFAULT],
  MCP_SERVER_URL: null,
  MCP_SERVER_TOKEN: null,
  MCP_LOWCODE_API_URL: null,
  OPENAI_MODEL: 'gpt-4.1-nano',
  AI_LLM_PROVIDER: 'openai',
  LLM_API_KEY: null,
  LLM_MODEL: 'gpt-4.1-nano',
  LLM_BASE_URL: null,
  REPOSITORY_ENABLED: true,
  REPOSITORY_CATALOG_PUBLISHED: false,
  GOOGLE_DRIVE_ENABLED: false,
  GOOGLE_CLIENT_ID: null,
  GOOGLE_API_KEY: null,
  GOOGLE_APP_ID: null,
  REPOSITORY_URL: 'https://api.net.lowcodejs.org',
  TEMPLATE: 'default',
  TEMPLATE_PRIMARY_COLOR: null,
  TEMPLATE_RADIUS: null,
  TEMPLATE_FONT_SANS: null,
  workspace: null,
  DATA_DRIVER: null,
  SETUP_COMPLETED: false,
  SETUP_CURRENT_STEP: 'admin',
  MIGRATION_DUAL_CONNECTION_AT: null,
  MIGRATION_DUAL_CONNECTION_DROPPED_AT: null,
  MIGRATION_STORAGE_LOCATION_AT: null,
  STORAGE_MIGRATION_LAST_RUN_AT: null,
  MIGRATION_RELATIONSHIP_LIFT_OUT_AT: null,
  MIGRATION_RELATIONSHIP_EMBEDDED_TO_LINKS_AT: null,
  MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT: null,
}

function setting(overrides: Partial<SettingRecord> = {}): Setting {
  return Setting.restore({ ...STORED, ...overrides })
}

describe('Setting > wizard', () => {
  it('opens the step the wizard is at', () => {
    expect(
      setting({ SETUP_CURRENT_STEP: 'name' }).openStep('name').isRight(),
    ).toBe(true)
  })

  it('refuses any step once the setup is done', () => {
    const open = setting({ SETUP_COMPLETED: true }).openStep('email')

    expect(open.value).toEqual({ code: 'SETUP_ALREADY_COMPLETED' })
  })

  it('refuses another step, naming the expected one', () => {
    const open = setting({ SETUP_CURRENT_STEP: 'storage' }).openStep('logos')

    expect(open.value).toEqual({
      code: 'SETUP_WRONG_STEP',
      expected: 'storage',
    })
  })

  it('expects `admin` when the stored step is empty', () => {
    const open = setting({ SETUP_CURRENT_STEP: null }).openStep('name')

    expect(open.value).toEqual({ code: 'SETUP_WRONG_STEP', expected: 'admin' })
  })

  it('walks the steps in order and ends after `email`', () => {
    expect(Setting.nextStep('admin')).toBe('name')
    expect(Setting.nextStep('name')).toBe('database')
    expect(Setting.nextStep('paging')).toBe('email')
    expect(Setting.progressAfter('upload')).toEqual({
      SETUP_CURRENT_STEP: 'paging',
    })
    expect(Setting.progressAfter('email')).toEqual({
      SETUP_CURRENT_STEP: null,
      SETUP_COMPLETED: true,
    })
  })
})

describe('Setting > data-table database (DATA_ is immutable)', () => {
  it('takes the first choice', () => {
    const instance = setting()

    expect(instance.chooseDataDriver('postgres').value).toBe('chosen')
    expect(instance.dataDriver).toBe('postgres')
  })

  it('keeps the same choice again without change', () => {
    const instance = setting({ DATA_DRIVER: 'mongo' })

    expect(instance.chooseDataDriver('mongo').value).toBe('kept')
    expect(instance.dataDriver).toBe('mongo')
  })

  it('refuses a different choice and keeps the stored one', () => {
    const instance = setting({ DATA_DRIVER: 'mongo' })

    expect(instance.chooseDataDriver('postgres').value).toEqual({
      code: 'DATA_DRIVER_ALREADY_CHOSEN',
    })
    expect(instance.dataDriver).toBe('mongo')
  })
})

describe('Setting > editable patch', () => {
  it('drops the installation-only keys: SETUP_, MIGRATION_ and DATA_', () => {
    expect(
      Setting.editable({
        SYSTEM_NAME: 'Novo',
        SETUP_COMPLETED: true,
        MIGRATION_STORAGE_LOCATION_AT: new Date(0),
        DATA_DRIVER: 'postgres',
      }),
    ).toEqual({ SYSTEM_NAME: 'Novo' })
  })

  it('drops a blank secret and keeps a typed one', () => {
    expect(
      Setting.editable({
        STORAGE_SECRET_KEY: '  ',
        EMAIL_PROVIDER_PASSWORD: '',
        LLM_API_KEY: 'chave',
      }),
    ).toEqual({ LLM_API_KEY: 'chave' })
  })

  it('keeps only real tables as clone templates', () => {
    const table = '64b7f0c2a1b2c3d4e5f60718'

    expect(Setting.cloneTables([table, 'not-an-id'])).toEqual([table])
  })

  it('tells an installation-only key', () => {
    expect(Setting.isInstanceOnly('DATA_DRIVER')).toBe(true)
    expect(Setting.isInstanceOnly('SYSTEM_NAME')).toBe(false)
  })
})

describe('Setting > configure', () => {
  it('refuses an s3 driver without endpoint, bucket and credentials', () => {
    const configured = setting().configure({ STORAGE_DRIVER: 's3' })

    expect(configured.value).toEqual({
      code: 'SETTING_STORAGE_INCOMPLETE',
      fields: [
        'STORAGE_ENDPOINT',
        'STORAGE_BUCKET',
        'STORAGE_ACCESS_KEY',
        'STORAGE_SECRET_KEY',
      ],
    })
  })

  it('counts what is already stored, and a blank secret as untouched', () => {
    const configured = setting({
      STORAGE_ENDPOINT: 'https://s3',
      STORAGE_BUCKET: 'b',
      STORAGE_ACCESS_KEY: 'k',
      STORAGE_SECRET_KEY: 's',
    }).configure({ STORAGE_DRIVER: 's3', STORAGE_SECRET_KEY: '' })

    expect(configured.value).toEqual({ STORAGE_DRIVER: 's3' })
  })

  it('requires the rest of the SMTP once the host is set', () => {
    const configured = setting().configure({
      EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      EMAIL_PROVIDER_PORT: 587,
    })

    expect(configured.value).toEqual({
      code: 'SETTING_EMAIL_INCOMPLETE',
      fields: ['EMAIL_PROVIDER_USER', 'EMAIL_PROVIDER_PASSWORD'],
    })
  })

  it('applies the edit without the immutable keys', () => {
    const instance = setting({ DATA_DRIVER: 'mongo' })

    const configured = instance.configure({
      SYSTEM_NAME: 'Novo',
      DATA_DRIVER: 'postgres',
    })

    expect(configured.value).toEqual({ SYSTEM_NAME: 'Novo' })
    expect(instance.snapshot()).toMatchObject({
      SYSTEM_NAME: 'Novo',
      DATA_DRIVER: 'mongo',
    })
  })
})

describe('Setting > master-only areas', () => {
  it('answers nothing when the form sends back the stored values', () => {
    expect(
      setting().masterOnlyChange({
        STORAGE_DRIVER: 'local',
        STORAGE_REGION: 'eu-west-1',
        SYSTEM_NAME: 'Outro',
      }),
    ).toBeNull()
  })

  it('does not count a blank secret: it means untouched', () => {
    expect(setting().masterOnlyChange({ STORAGE_SECRET_KEY: '' })).toBeNull()
  })

  it('names the first area the patch changes', () => {
    expect(
      setting().masterOnlyChange({
        STORAGE_BUCKET: 'mine',
        MCP_LOWCODE_API_URL: 'https://evil.example.com',
      }),
    ).toEqual({ code: 'SETTING_STORAGE_MASTER_ONLY' })
    expect(
      setting().masterOnlyChange({
        MCP_LOWCODE_API_URL: 'https://evil.example.com',
      }),
    ).toEqual({ code: 'SETTING_MCP_API_MASTER_ONLY' })
    expect(
      setting({ REPOSITORY_CATALOG_PUBLISHED: false }).masterOnlyChange({
        REPOSITORY_CATALOG_PUBLISHED: true,
      }),
    ).toEqual({ code: 'SETTING_CATALOG_MASTER_ONLY' })
  })
})

describe('Setting > secret on endpoint change', () => {
  const stored = setting({
    EMAIL_PROVIDER_HOST: 'smtp.antigo',
    EMAIL_PROVIDER_PASSWORD: 'senha',
  })

  it('asks for the secret again when the address changes', () => {
    expect(stored.secretToResend('EMAIL_PROVIDER_HOST', 'smtp.novo', {})).toBe(
      'EMAIL_PROVIDER_PASSWORD',
    )
  })

  it('lets the change pass with the secret resent', () => {
    expect(
      stored.secretToResend('EMAIL_PROVIDER_HOST', 'smtp.novo', {
        EMAIL_PROVIDER_PASSWORD: 'outra',
      }),
    ).toBeNull()
  })

  it('ignores an untouched or unchanged address', () => {
    expect(
      stored.secretToResend('EMAIL_PROVIDER_HOST', undefined, {}),
    ).toBeNull()
    expect(
      stored.secretToResend('EMAIL_PROVIDER_HOST', 'smtp.antigo', {}),
    ).toBeNull()
  })

  it('has nothing to resend when no secret is stored', () => {
    expect(
      setting().secretToResend('LLM_BASE_URL', 'http://ollama', {}),
    ).toBeNull()
  })

  it('names the first secret of an address with two', () => {
    expect(
      setting({ OPENAI_API_KEY: 'k' }).secretToResend(
        'LLM_BASE_URL',
        'http://outro',
        {},
      ),
    ).toBe('LLM_API_KEY')
  })
})
