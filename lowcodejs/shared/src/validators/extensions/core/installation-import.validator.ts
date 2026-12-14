import {
  z,
  partialFields,
  optionalText,
  requiredText,
  ValidatorRules,
} from '../../../validator.js'

/**
 * Only a MongoDB connection string, and with a real host after the scheme.
 *
 * The `.+` from before accepted `mongodb://` followed by anything, space and
 * slash included. Restricting the scheme closes the door to `file://` and the like,
 * but says **nothing** about the target: `mongodb://169.254.169.254/` passes
 * any scheme regex.
 *
 * The target guard (resolves the host and rejects an internal IP) lives in
 * `source-reader.service.ts`, at the door that opens the connection, and not here: it
 * depends on DNS, and this module is evaluated on import.
 */
const MONGO_URL_REGEX = /^mongodb(\+srv)?:\/\/[^\s/]+/

/** The schema pieces of the installation-import extension: Zod factories its validators share. */
export class InstallationImportSchemas {
  private static readonly databaseName = () => {
    return requiredText(64)
  }

  /** Document identifier in the routes of this extension. */
  private static readonly identifierParam = () => {
    return requiredText()
  }

  static readonly connectionCreateBody = () => {
    return {
      name: requiredText(120),
      url: requiredText(2048).regex(MONGO_URL_REGEX),
      systemDatabase: InstallationImportSchemas.databaseName(),
      /**
       * Optional: when the source predates migration 01, the dynamic collections
       * live in the system database itself and there is no second name to provide.
       */
      dataDatabase: InstallationImportSchemas.databaseName()
        .nullable()
        .optional(),
    }
  }

  static readonly connectionIdParams = () => {
    return {
      id: InstallationImportSchemas.identifierParam(),
    }
  }

  static readonly connectionTableParams = () => {
    return {
      id: InstallationImportSchemas.identifierParam(),
      table: requiredText(),
    }
  }

  static readonly tableIntrospectionQuery = () => {
    return {
      /** How many records to read to build the sample of real values. */
      sampleSize: z.coerce.number().int().min(0).max(50).default(5),
    }
  }

  /** Sequential phases: creates the table, then the fields, then the records. */
  private static readonly planScope = () => {
    return z.enum(['table', 'table+fields', 'full'])
  }

  /**
   * How many per-record failures the job tolerates before aborting. Zero means
   * "abort on the first"; it does not mean "unlimited".
   */
  private static readonly errorThreshold = () => {
    return z.number().int().min(0).max(100_000)
  }

  static readonly planCreateBody = () => {
    return {
      sourceConnectionId: InstallationImportSchemas.identifierParam(),
      errorThreshold: InstallationImportSchemas.errorThreshold().default(50),
      tables: z
        .array(
          z.object({
            /** Slug of the table at the source. */
            source: requiredText(),
            /**
             * Target table. Missing asks for auto-match; if not even auto-match
             * finds one, the table is created with `createName`.
             */
            targetTableId: InstallationImportSchemas.identifierParam()
              .nullable()
              .optional(),
            createName: requiredText(120).nullable().optional(),
            scope: InstallationImportSchemas.planScope().default('full'),
            /** Mongo filter in JSON, applied when reading the source. */
            filter: optionalText(4096),
          }),
        )
        .min(1),
    }
  }

  static readonly planIdParams = () => {
    return { id: InstallationImportSchemas.identifierParam() }
  }

  static readonly jobIdParams = () => {
    return { id: InstallationImportSchemas.identifierParam() }
  }

  private static readonly fieldDefinition = () => {
    return z.object({
      name: requiredText(),
      slug: requiredText(),
      type: requiredText(),
      format: z.string().trim().max(255).nullable(),
      multiple: z.boolean(),
      required: z.boolean(),
      dropdown: z
        .array(
          z.object({
            id: z.string().max(255),
            label: z.string().max(255),
          }),
        )
        .nullable(),
    })
  }

  private static readonly transform = () => {
    return z.object({
      dateFormat: z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']).optional(),
      trim: z.boolean().optional(),
    })
  }

  /**
   * Union discriminated by `action`: what the mapping screen produces. A missing or
   * unknown `action` is an error on the field, not silence.
   */
  private static readonly planFieldMapping = () => {
    return z.discriminatedUnion('action', [
      z.object({
        source: requiredText(),
        action: z.literal('map'),
        target: requiredText(),
        transform: InstallationImportSchemas.transform().optional(),
      }),
      z.object({
        source: requiredText(),
        action: z.literal('create'),
        as: InstallationImportSchemas.fieldDefinition(),
      }),
      z.object({
        source: requiredText(),
        action: z.literal('ignore'),
      }),
    ])
  }

  private static readonly planTable = () => {
    return z.object({
      source: z.object({
        id: z.string().max(255),
        slug: requiredText(),
        collection: requiredText(),
      }),
      target: z.union([
        z.object({ id: InstallationImportSchemas.identifierParam() }),
        z.object({
          create: z.literal(true),
          name: requiredText(),
        }),
      ]),
      scope: InstallationImportSchemas.planScope(),
      fields: z.array(InstallationImportSchemas.planFieldMapping()),
      valueMaps: z
        .record(
          z.string(),
          z.record(z.string(), z.string().max(2048).nullable()),
        )
        .optional(),
      filter: optionalText(4096),
    })
  }

  /**
   * Editing the plan through the mapping screen.
   *
   * The plan is a document, not screen state: without this route the pairing the
   * user adjusts would not survive an F5, and the `dry-run` would keep looking
   * at the automatic suggestion instead of at their decision.
   */
  static readonly planUpdateBody = () => {
    // The shape of `tables` is the mapping screen's, not the create's: only
    // what is omittable and never `null` comes from the same mould (`backend.md` §4.4).
    return partialFields({
      errorThreshold: InstallationImportSchemas.errorThreshold(),
      tables: z.array(InstallationImportSchemas.planTable()).min(1),
    })
  }

  static readonly dryRunBody = () => {
    return {
      /** How many records per table the preview processes. */
      limit: z.number().int().min(1).max(200).default(20),
    }
  }
}

export type InstallationImportConnectionCreateBody = z.infer<
  typeof InstallationImportConnectionCreateValidator
>
export type InstallationImportPlanCreateBody = z.infer<
  typeof InstallationImportPlanCreateValidator
>

export type InstallationImportPlanUpdateBody = z.infer<
  typeof InstallationImportPlanUpdateValidator
>['body']

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const InstallationImportConnectionCreateValidator = z.object(
  InstallationImportSchemas.connectionCreateBody(),
)

export const InstallationImportConnectionTableValidator = z.object({
  params: z.object(InstallationImportSchemas.connectionTableParams()),
  query: z.object(InstallationImportSchemas.tableIntrospectionQuery()),
})

export const InstallationImportConnectionTablesValidator = z.object(
  InstallationImportSchemas.connectionIdParams(),
)

export const InstallationImportJobFailuresValidator = z.object(
  InstallationImportSchemas.jobIdParams(),
)

export const InstallationImportJobShowValidator = z.object(
  InstallationImportSchemas.jobIdParams(),
)

export const InstallationImportJobStartValidator = z.object(
  InstallationImportSchemas.planIdParams(),
)

export const InstallationImportPlanCreateValidator = z.object(
  InstallationImportSchemas.planCreateBody(),
)

export const InstallationImportPlanPreviewValidator = z.object({
  params: z.object(InstallationImportSchemas.planIdParams()),
  body: ValidatorRules.optionalBody(
    z.object(InstallationImportSchemas.dryRunBody()),
  ),
})

export const InstallationImportPlanShowValidator = z.object(
  InstallationImportSchemas.planIdParams(),
)

export const InstallationImportPlanUpdateValidator = z.object({
  params: z.object(InstallationImportSchemas.planIdParams()),
  body: ValidatorRules.optionalBody(
    z.object(InstallationImportSchemas.planUpdateBody()),
  ),
})
