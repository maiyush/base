import { describe, expect, it } from 'vitest'

import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { menuFormDefaultValues } from '#/routes/_private/menus/-components/form-fields'
import { settingUpdateFormDefaultValues } from '#/routes/_private/settings/-components/settings-constants'
import {
  AdministratorWorkspaceCreateValidator,
  AdministratorWorkspaceImportValidator,
  z,
} from '@lowcodejs/shared'
import * as shared from '@lowcodejs/shared'

import {
  FieldFormValidator,
  fieldCreateFormDefaultValues,
  fieldUpdateFormDefaultValues,
} from './field-form-defaults'
import {
  fieldFormMessages,
  messages,
  workspaceFormMessages,
} from './validator-messages'
import type { ValidatorUnderTest } from './validator-test-helpers'
import { fieldsWithErrors, formValidators } from './validator-test-helpers'
import { DEFAULT_ROW_ACCESS_SETTINGS } from '../routes/_private/extensions/-components/row-access'

/**
 * Every form schema (the screen extension, next to its form) and every export
 * of `@lowcodejs/shared` (the schema the screen and the API share), to find the
 * validator by name.
 */
const validator: Record<string, unknown> = {
  ...formValidators,
  ...shared,
}

/**
 * The validators' behavior, not their shape.
 *
 * It is the pair of `validator.test.ts`: that one walks `toJSONSchema()` and checks
 * structural invariants; this one **runs** the validators against real
 * payloads. The difference is not academic: `tsc`, lint and introspection
 * passed with three behavior bugs standing, and this suite found them:
 *
 * - a SEPARATOR menu did not save, because `.parse(v => v ?? '')` produces
 *   `''`, `convertEmptyStringsToNull` turns it into `null` and the `string` rule
 *   rejects it as required;
 * - `z.custom` failed an empty field, because it treats `null` as absence;
 * - the setup wizard accepted different passwords, because the
 *   `.confirmed()` that section 3 of `the Zod docs` describes was missing.
 *
 * Both directions matter, and the first is the one nobody remembers to test:
 * **the initial form state must pass**. A schema that rejects its
 * own `defaultValues` makes the screen impossible to save, and no type
 * flags it.
 */

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

/**
 * The fields each form builds in `defaultValues`, at the valid minimum.
 *
 * Every validator wired to a `zodResolver()` goes in here, with one noted
 * exception: `WorkspaceTableImportValidator`. The import wizard validates **per
 * step** (`trigger(FILE_IMPORT_STEP_FIELDS[step])`), and `columns` is born `[]`
 * against a `.minLength(1)` on purpose; its initial state is incomplete
 * by design, not by bug, so this suite's invariant does not apply.
 */
const ESTADO_INICIAL: Record<string, unknown> = {
  AuthenticationSessionSignInValidator: { email: 'a@b.com', password: 'x' },
  UserSignUpFormValidator: {
    name: 'A',
    email: 'a@b.com',
    password: 'Aa1@aaaa',
    confirmPassword: 'Aa1@aaaa',
  },
  AuthenticationSessionRequestCodeValidator: { email: 'a@b.com' },
  UserValidateCodeFormValidator: { code: '123456' },
  UserResetPasswordFormValidator: {
    password: 'Aa1@aaaa',
    confirmPassword: 'Aa1@aaaa',
  },
  SetupStepSubmitAdminValidator: {
    name: 'A',
    email: 'a@b.com',
    password: 'Aa1@aaaa',
    confirmPassword: 'Aa1@aaaa',
  },
  // The wizard steps, with each screen's defaultValues: blank SMTP and S3
  // must pass, because both steps accept moving on without them.
  SetupStepSubmitEmailValidator: {
    EMAIL_PROVIDER_HOST: '',
    EMAIL_PROVIDER_PORT: null,
    EMAIL_PROVIDER_USER: '',
    EMAIL_PROVIDER_PASSWORD: '',
    EMAIL_PROVIDER_FROM: '',
  },
  SetupStepSubmitStorageValidator: {
    STORAGE_DRIVER: 'local',
    STORAGE_ENDPOINT: '',
    STORAGE_REGION: 'us-east-1',
    STORAGE_BUCKET: '',
    STORAGE_ACCESS_KEY: '',
    STORAGE_SECRET_KEY: '',
  },
  SetupStepSubmitNameValidator: {
    SYSTEM_NAME: 'S',
    LOCALE: 'pt-br',
    WORKSPACE_NAME: '',
  },
  SetupStepSubmitLogosValidator: {
    LOGO_SMALL_URL: null,
    LOGO_LARGE_URL: null,
  },
  SetupStepSubmitDatabaseValidator: { DATA_DRIVER: 'mongo' },
  SetupStepSubmitPagingValidator: { PAGINATION_PER_PAGE: 20 },
  SetupStepSubmitUploadValidator: {
    FILE_UPLOAD_MAX_SIZE: 10485760,
    FILE_UPLOAD_ACCEPTED: 'jpg;jpeg;png;pdf',
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
  },
  WorkspaceUpdateFormValidator: { name: 'Acme', description: '' },
  AdministratorUserCreateValidator: {
    name: 'A',
    email: 'a@b.com',
    group: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    groups: [],
    password: 'Aa1@aaaa',
  },
  AdministratorUserGroupCreateValidator: {
    name: 'G',
    description: '',
    permissions: ['aaaaaaaaaaaaaaaaaaaaaaaa'],
    encompasses: [],
  },
  AccountProfileFormValidator: {
    name: 'A',
    email: 'a@b.com',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    notificationsEnabled: false,
  },
  CloneTableFormValidator: { name: 'T', MODEL_CLONE_TABLES: 'modelo' },
  TableCreateFormValidator: {
    name: 'T',
    slug: 't',
    logo: null,
    logoFile: [],
    style: 'LIST',
  },
  TableMethodsFormValidator: { onLoad: '', beforeSave: '', afterSave: '' },
  ForumChannelFormValidator: {
    label: 'L',
    description: '',
    privacy: 'publico',
    members: [],
  },
  KanbanListFormValidator: { label: 'L', color: '' },
  DocumentSidebarFormValidator: { label: 'L' },
  TableDetailFormValidator: {
    name: 'T',
    slug: 't',
    description: '',
    style: 'LIST',
    logo: null,
    logoFile: [],
    permissions: {},
    members: [],
    owner: OID,
    order: 'none',
    rowSlugFieldId: null,
    layoutFields: {
      title: '',
      description: '',
      cover: '',
      category: '',
      startDate: '',
      endDate: '',
      color: '',
      participants: '',
      reminder: '',
    },
  },
  UserUpdateFormValidator: {
    name: 'A',
    email: 'a@b.com',
    password: '',
    status: 'ACTIVE',
    group: OID,
    groups: [],
  },
  ImageDialogFormValidator: {
    src: 'https://exemplo.com/a.png',
    alt: null,
    title: null,
    width: null,
    height: null,
    border: null,
    hspace: null,
    vspace: null,
    align: null,
    href: null,
    target: null,
    id: null,
    class: null,
  },
  WorkspaceFileBatchFormValidator: {
    titleFieldId: OID,
    fileFieldId: OID,
    entries: [
      { key: 'k', path: null, storage: null, name: 'a.pdf', title: 'A' },
    ],
  },

  // It comes from the real defaults module, not from a literal written here: the
  // bug that motivated these lines was exactly the screen defaultValues
  // failing its own schema, and a separate fixture would age without warning.
  // The default is Table (not Separator), which requires the table: the fixture carries it.
  MenuFormValidator: { ...menuFormDefaultValues, name: 'M', table: OID },

  // The whole Settings screen, with the defaults it builds. Without
  // `.nullable().optional()` in `settingText()` this failed fourteen optional
  // fields at once, and, with the `local` driver, in four of them the message
  // did not even show: the storage card does not render the S3 fields, so the
  // Save button just stayed silent.
  SettingUpdateFormValidator: settingUpdateFormDefaultValues,
  FieldNativeFormValidator: {
    ...fieldUpdateFormDefaultValues,
    name: 'createdAt',
    slug: 'createdAt',
    type: 'CREATED_AT',
    format: '',
    trashed: false,
  },

  FieldFormValidator: {
    ...fieldCreateFormDefaultValues,
    name: 'C',
    slug: 'campo',
    type: 'TEXT_SHORT',
    format: 'ALPHA_NUMERIC',
  },
  FieldUpdateFormValidator: {
    ...fieldUpdateFormDefaultValues,
    name: 'C',
    slug: 'campo',
    type: 'TEXT_SHORT',
    format: 'ALPHA_NUMERIC',
  },
}

// A name that is not an exported validator brings the test down here, with the name in the
// message, and the caller gets the validator already narrowed, without `!`.
function validatorOf(nameValue: string): ValidatorUnderTest {
  const alvo = validator[nameValue]
  if (!(alvo instanceof z.ZodType)) {
    throw new Error(
      `${nameValue} nao e um validator de formulario nem do shared`,
    )
  }

  return alvo
}

describe('validator > the initial form state', () => {
  for (const [nameItem, payload] of Object.entries(ESTADO_INICIAL)) {
    it(`${nameItem} accepts its own defaultValues`, () => {
      const validatorValue = validatorOf(nameItem)

      expect(fieldsWithErrors(validatorValue, payload)).toEqual([])
    })
  }
})

describe('validator > the Settings screen', () => {
  it('accepts every optional field blank', () => {
    const validatorItem = validatorOf('SettingUpdateFormValidator')
    const tudoEmBranco = {
      ...settingUpdateFormDefaultValues,
      SYSTEM_DESCRIPTION: '',
      FILE_UPLOAD_ACCEPTED: '',
      OPENAI_MODEL: '',
      AI_LLM_PROVIDER: '',
      LLM_MODEL: '',
      LLM_BASE_URL: '',
      REPOSITORY_URL: '',
      STORAGE_REGION: '',
    }

    expect(fieldsWithErrors(validatorItem, tudoEmBranco)).toEqual([])
  })

  /**
   * `z.object()` drops an undeclared key, with no error. `MODEL_CLONE_TABLES`
   * was missing from the schema, so the "Modelo de Tabelas" card selection
   * vanished from the resolver output and the payload went out without it: the card
   * never saved, and nothing on screen said so.
   */
  it('does not drop MODEL_CLONE_TABLES from the payload', () => {
    const validatorEntry = validatorOf('SettingUpdateFormValidator')
    const outcome = validatorEntry.parse({
      ...settingUpdateFormDefaultValues,
      MODEL_CLONE_TABLES: [OID],
    })

    expect(outcome).toMatchObject({ MODEL_CLONE_TABLES: [OID] })
  })

  /**
   * A blank logo must come out `null`, not `''`: `onValid` sends
   * `value.LOGO_SMALL_URL ?? undefined`, so an `''` would travel in the body and
   * erase the stored logo of whoever only touched the system name.
   */
  it('leaves an empty logo URL as null, not as an empty string', () => {
    const validatorRef = validatorOf('SettingUpdateFormValidator')
    const outcomeValue = validatorRef.parse({
      ...settingUpdateFormDefaultValues,
      LOGO_SMALL_URL: null,
      LOGO_LARGE_URL: '',
    })

    expect(outcomeValue).toMatchObject({
      LOGO_SMALL_URL: null,
      LOGO_LARGE_URL: null,
    })
  })
})

describe('validator > the conditional rules fire', () => {
  const menu = {
    name: 'M',
    position: '1',
    extension: null,
    visibility: { kind: 'PUBLIC', group: null },
    icon: null,
    isInitial: false,
    iconFile: [],
  }

  it('a SEPARATOR menu does not require table, HTML or URL', () => {
    const validador = validatorOf('MenuFormValidator')

    expect(fieldsWithErrors(validador, { ...menu, type: 'SEPARATOR' })).toEqual(
      [],
    )
  })

  it('a PAGE menu requires the HTML, and only it', () => {
    const validador = validatorOf('MenuFormValidator')

    expect(fieldsWithErrors(validador, { ...menu, type: 'PAGE' })).toEqual([
      'html',
    ])
  })

  it('a TABLE menu requires the table', () => {
    const validador = validatorOf('MenuFormValidator')

    expect(fieldsWithErrors(validador, { ...menu, type: 'TABLE' })).toEqual([
      'table',
    ])
  })

  it('the menu icon only accepts a storage address', () => {
    const validador = validatorOf('MenuFormValidator')
    const base = { ...menu, type: 'SEPARATOR' }

    expect(
      fieldsWithErrors(validador, {
        ...base,
        icon: 'https://rastreio.example/pixel.gif',
      }),
    ).toEqual(['icon'])
    expect(
      fieldsWithErrors(validador, {
        ...base,
        icon: 'http://localhost:3000/storage/a1b2c3.webp?expires=1&signature=f',
      }),
    ).toEqual([])
  })

  it('EXTERNAL menu rejects a malformed URL', () => {
    const validador = validatorOf('MenuFormValidator')
    const payload = { ...menu, type: 'EXTERNAL', url: 'nao-e-url' }

    expect(fieldsWithErrors(validador, payload)).toEqual(['url'])
  })

  it('the table hook requires the IIFE form', () => {
    const validador = validatorOf('TableMethodsFormValidator')
    const payload = { onLoad: 'console.log(1)', beforeSave: '', afterSave: '' }

    expect(fieldsWithErrors(validador, payload)).toEqual(['onLoad'])
  })

  it('the current password is only required when the new one came', () => {
    const validador = validatorOf('AccountProfileFormValidator')
    const payload = {
      name: 'A',
      email: 'a@b.com',
      currentPassword: '',
      newPassword: 'Aa1@aaaa',
      confirmPassword: 'Aa1@aaaa',
      notificationsEnabled: false,
    }

    expect(fieldsWithErrors(validador, payload)).toEqual(['currentPassword'])
  })

  const fieldValue = {
    ...fieldCreateFormDefaultValues,
    name: 'C',
    slug: 'campo',
  }

  it('a field that is not RELATIONSHIP does not require the relationship', () => {
    const validador = validatorOf('FieldFormValidator')
    const payload = {
      ...fieldValue,
      type: 'TEXT_SHORT',
      format: 'ALPHA_NUMERIC',
    }

    expect(fieldsWithErrors(validador, payload)).toEqual([])
  })

  it('a RELATIONSHIP field requires the table and the order', () => {
    const validador = validatorOf('FieldFormValidator')
    // The order is born 'asc' in the form; empty here to prove the rule.
    const payload = {
      ...fieldValue,
      type: 'RELATIONSHIP',
      relationship: { ...fieldValue.relationship, order: '' },
    }

    expect(fieldsWithErrors(validador, payload)).toEqual([
      'relationship.tableId',
      'relationship.order',
    ])
  })
})

describe('validator > field form label', () => {
  it('an empty name asks for the "titulo exibido", which is the screen label', () => {
    const payload = {
      ...fieldCreateFormDefaultValues,
      name: '',
      slug: 'campo',
      type: 'TEXT_SHORT',
      format: 'ALPHA_NUMERIC',
    }

    try {
      FieldFormValidator.parse(payload, { error: fieldFormMessages.error })
      expect.unreachable('o name vazio tinha que reprovar')
    } catch (failure) {
      const issues = FormSchema.issues(failure)
      if (!issues) throw failure
      const messageValue = issues.find((item) => item.field === 'name')
      expect(messageValue?.message).toBe('Informe o título exibido')
    }
  })
})

describe('validator > the setup steps', () => {
  it('the SMTP host drags along port, user, password and sender', () => {
    const campos = fieldsWithErrors(
      validatorOf('SetupStepSubmitEmailValidator'),
      {
        EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      },
    )

    expect(campos.sort()).toEqual([
      'EMAIL_PROVIDER_FROM',
      'EMAIL_PROVIDER_PASSWORD',
      'EMAIL_PROVIDER_PORT',
      'EMAIL_PROVIDER_USER',
    ])
  })

  it('S3 requires endpoint, bucket and both keys, and not the region', () => {
    const campos = fieldsWithErrors(
      validatorOf('SetupStepSubmitStorageValidator'),
      { STORAGE_DRIVER: 's3', STORAGE_REGION: '' },
    )

    expect(campos.sort()).toEqual([
      'STORAGE_ACCESS_KEY',
      'STORAGE_BUCKET',
      'STORAGE_ENDPOINT',
      'STORAGE_SECRET_KEY',
    ])
  })

  it('an erased (null) upload size fails', () => {
    const campos = fieldsWithErrors(
      validatorOf('SetupStepSubmitUploadValidator'),
      {
        FILE_UPLOAD_MAX_SIZE: null,
        FILE_UPLOAD_ACCEPTED: 'pdf',
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
      },
    )

    expect(campos).toEqual(['FILE_UPLOAD_MAX_SIZE'])
  })
})

describe('validator > the tools and the Row Access sheet', () => {
  it('clone requires a template and rejects a spaces-only prefix', () => {
    const campos = fieldsWithErrors(validatorOf('TableCloneValidator'), {
      baseTableIds: [],
      copyDataTableIds: [],
      name: '   ',
    })

    expect(campos.sort()).toEqual(['baseTableIds', 'name'])
  })

  it('the connection accepts a blank dynamic data database', () => {
    const campos = fieldsWithErrors(validatorOf('ConnectionCreateValidator'), {
      name: 'Origem',
      url: 'mongodb://host:27017',
      systemDatabase: 'lowcodejs',
      dataDatabase: '',
    })

    expect(campos).toEqual([])
  })

  it('the document type requires at least one field and a slug key', () => {
    const tipo = { id: 'cnh', name: 'CNH', description: '' }
    const validador = validatorOf('DocumentTypeFormValidator')

    expect(
      fieldsWithErrors(validador, { ...tipo, responseFields: [] }),
    ).toEqual(['responseFields'])
    expect(
      fieldsWithErrors(validador, {
        ...tipo,
        responseFields: [{ key: '-ruim', label: 'R', type: 'string' }],
      }),
    ).toEqual(['responseFields.0.key'])
  })

  it('the default Row Access config passes, and the invalid group field slug does not', () => {
    const validador = validatorOf('RowAccessSheetValidator')
    const config = { tableIds: [OID], ...DEFAULT_ROW_ACCESS_SETTINGS }

    expect(fieldsWithErrors(validador, config)).toEqual([])
    expect(
      fieldsWithErrors(validador, {
        ...config,
        fieldVisibility: { enabled: true, fieldSlug: 'Grupo X' },
      }),
    ).toEqual(['fieldVisibility.fieldSlug'])
  })
})

describe('validator > the workspace dialogs', () => {
  function messagesOf(payload: unknown): Record<string, string> {
    try {
      AdministratorWorkspaceCreateValidator.parse(payload, {
        error: workspaceFormMessages.error,
      })
      return {}
    } catch (failureValue) {
      const issues = FormSchema.issues(failureValue)
      if (!issues) throw failureValue
      return Object.fromEntries(
        issues.map((item) => [item.field, item.message]),
      )
    }
  }

  it('blank name and identifier ask for the screen labels', () => {
    expect(messagesOf({ name: '', slug: '' })).toEqual({
      name: 'Informe o nome',
      slug: 'Informe o identificador',
    })
  })

  it('a spaces-only name says "Informe o nome"', () => {
    const failures = messagesOf({ name: '   ', slug: 'acme' })
    expect(failures).toEqual({ name: 'Informe o nome' })
  })

  it('without a template it does not send cloneFrom, and an empty description becomes null', () => {
    const outcomeItem = AdministratorWorkspaceCreateValidator.parse({
      name: 'Acme',
      slug: 'acme',
      description: '',
    })

    expect(outcomeItem).toEqual({
      name: 'Acme',
      slug: 'acme',
      description: null,
    })
  })

  it('the import takes the package as it came', () => {
    const outcomeEntry = AdministratorWorkspaceImportValidator.parse({
      name: 'Acme',
      slug: 'acme-copia',
      description: null,
      package: { tables: [] },
    })

    expect(outcomeEntry.package).toEqual({ tables: [] })
  })
})

describe('validator > password confirmation', () => {
  // The asymmetry of section 3 of the Zod docs: the client declares `confirmPassword`
  // because Zod only puts in the validated payload what the schema declares, and it is
  // the declaration that makes the confirmation reach the request body.
  const casos = [
    'UserSignUpFormValidator',
    'UserResetPasswordFormValidator',
    'SetupStepSubmitAdminValidator',
  ]

  for (const nameEntry of casos) {
    it(`${nameEntry} fails different passwords, on the confirmation field`, () => {
      const validador = validatorOf(nameEntry)
      const payload = {
        name: 'A',
        email: 'a@b.com',
        password: 'Aa1@aaaa',
        confirmPassword: 'Bb2@bbbb',
      }

      expect(fieldsWithErrors(validador, payload)).toContain('confirmPassword')
    })
  }
})

describe('validator > password policy', () => {
  // Minimum of 8 characters (it was 6), besides the four classes of
  // `PASSWORD_REGEX`. It is the same rule as the backend `strongPassword()`.
  it('fails a 7-character password and accepts an 8-character one', () => {
    const validador = validatorOf('UserResetPasswordFormValidator')

    expect(
      fieldsWithErrors(validador, {
        password: 'Aa1@aaa',
        confirmPassword: 'Aa1@aaa',
      }),
    ).toContain('password')
    expect(
      fieldsWithErrors(validador, {
        password: 'Aa1@aaaa',
        confirmPassword: 'Aa1@aaaa',
      }),
    ).not.toContain('password')
  })
})

describe('validator > array item', () => {
  it('points to the position, not the raw index', () => {
    const validador = validatorOf('AdministratorUserGroupCreateValidator')
    const payload = {
      name: 'G',
      description: '',
      permissions: ['NAO-E-UM-OBJECT-ID'],
      encompasses: [],
    }

    try {
      validador.parse(payload, { error: messages.error })
      expect.unreachable('o id malformado tinha que reprovar')
    } catch (failureItem) {
      const issues = FormSchema.issues(failureItem)
      if (!issues) throw failureItem

      // The key is the path (`permissions.0`), which is what marks the input; the
      // message counts the position 1-based, which is how the user counts.
      expect(issues[0]?.field).toBe('permissions.0')
      expect(issues[0]?.message).toContain('item 1')
    }
  })
})
