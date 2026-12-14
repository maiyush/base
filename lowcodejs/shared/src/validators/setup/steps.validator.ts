import { DATA_DRIVERS } from '../../enums/data-driver.js'
import {
  brandingUrl,
  confirmed,
  email,
  enumOf,
  locale,
  optionalText,
  requiredText,
  requiredWhen,
  requiredWith,
  storageDriver,
  strongPassword,
  z,
  optionalField,
} from '../../validator.js'

/**
 * The setup wizard steps the screen and the API share: the same schema on
 * both sides (_standards/architecture.md §10).
 *
 * The cross rules are `requiredWhen` for what the S3 driver requires and
 * `requiredWith` for what the SMTP host drags along. The error points to the field
 * that was missing, and not to the trigger field.
 */

/** SMTP: a filled host drags along port, user, password and sender. */
export const SetupStepSubmitEmailValidator = requiredWith(
  z.object({
    EMAIL_PROVIDER_HOST: optionalText(),
    EMAIL_PROVIDER_PORT: z.number().nullable().optional(),
    EMAIL_PROVIDER_USER: optionalText(),
    EMAIL_PROVIDER_PASSWORD: optionalText(),
    EMAIL_PROVIDER_FROM: optionalText(),
  }),
  'EMAIL_PROVIDER_HOST',
  [
    'EMAIL_PROVIDER_PORT',
    'EMAIL_PROVIDER_USER',
    'EMAIL_PROVIDER_PASSWORD',
    'EMAIL_PROVIDER_FROM',
  ],
)
export type SetupStepSubmitEmailPayload = z.infer<
  typeof SetupStepSubmitEmailValidator
>

export const SetupStepSubmitNameValidator = z.object({
  SYSTEM_NAME: requiredText(100),
  LOCALE: locale(),
  /**
   * Name of the **default workspace**, which this step creates from the installation.
   * Separate from `SYSTEM_NAME` because the two name different things: the
   * system is the brand, and the workspace is a container next to those that come
   * later. Absent = inherits `SYSTEM_NAME`, the common case and the screen's default.
   */
  WORKSPACE_NAME: optionalField(requiredText(120)),
})
export type SetupStepSubmitNamePayload = z.infer<
  typeof SetupStepSubmitNameValidator
>

export const SetupStepSubmitDatabaseValidator = z.object({
  DATA_DRIVER: enumOf(DATA_DRIVERS),
})
export type SetupStepSubmitDatabasePayload = z.infer<
  typeof SetupStepSubmitDatabaseValidator
>

export const SetupStepSubmitPagingValidator = z.object({
  PAGINATION_PER_PAGE: z.number().min(1),
  MODEL_CLONE_TABLES: z.array(z.string().trim().max(255)).optional(),
})
export type SetupStepSubmitPagingPayload = z.infer<
  typeof SetupStepSubmitPagingValidator
>

export const SetupStepSubmitUploadValidator = z.object({
  FILE_UPLOAD_MAX_SIZE: z.number().min(1),
  FILE_UPLOAD_ACCEPTED: requiredText(2048),
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: z.number().min(1),
})
export type SetupStepSubmitUploadPayload = z.infer<
  typeof SetupStepSubmitUploadValidator
>

/** With the `s3` driver, endpoint, bucket and both keys are required. */
export const SetupStepSubmitStorageValidator = requiredWhen(
  z.object({
    STORAGE_DRIVER: storageDriver(),
    STORAGE_ENDPOINT: z.string().trim().max(2048).optional(),
    STORAGE_REGION: z.string().trim().max(255).optional(),
    STORAGE_BUCKET: z.string().trim().max(255).optional(),
    STORAGE_ACCESS_KEY: z.string().trim().max(255).optional(),
    STORAGE_SECRET_KEY: z.string().trim().max(255).optional(),
  }),
  'STORAGE_DRIVER',
  (driver) => driver === 's3',
  [
    'STORAGE_ENDPOINT',
    'STORAGE_BUCKET',
    'STORAGE_ACCESS_KEY',
    'STORAGE_SECRET_KEY',
  ],
)
export type SetupStepSubmitStoragePayload = z.infer<
  typeof SetupStepSubmitStorageValidator
>

/**
 * The administrator: the API checks the password confirmation (`confirmed`), and the
 * error marks the second input, not the first.
 */
export const SetupStepSubmitAdminValidator = confirmed(
  z.object({
    name: requiredText(),
    email: email(),
    password: strongPassword(),
    confirmPassword: requiredText(),
  }),
  'password',
  'confirmPassword',
)
export type SetupStepSubmitAdminPayload = z.infer<
  typeof SetupStepSubmitAdminValidator
>

/** The logos: the URL scheme goes through the navigation destination rule. */
export const SetupStepSubmitLogosValidator = z.object({
  LOGO_SMALL_URL: brandingUrl(),
  LOGO_LARGE_URL: brandingUrl(),
})
export type SetupStepSubmitLogosPayload = z.infer<
  typeof SetupStepSubmitLogosValidator
>
