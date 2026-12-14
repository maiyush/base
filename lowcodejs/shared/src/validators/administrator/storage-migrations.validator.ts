import { ValidatorRules, z } from '../../validator.js'

/** The schema pieces of administrator/storage-migrations: Zod factories its validators share. */
export class AdministratorStorageMigrationsSchemas {
  /**
   * Entry of the `storage-migration` slice. Without `concurrency`, the use-case
   * takes the backend's ENV default (`STORAGE_MIGRATION_CONCURRENCY`).
   */
  static readonly storageMigrationStart = () => {
    return {
      concurrency: z.number().int().min(1).max(20).optional(),
      retry_failed_only: z.boolean().default(false),
    }
  }

  static readonly storageMigrationCleanup = () => {
    return {
      confirm: z.boolean(),
    }
  }
}

export type AdministratorStorageMigrationCleanupInput = z.infer<
  typeof AdministratorStorageMigrationCleanupValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

// An absent body is read as `{}`: the answer is the 422 of `confirm`.
export const AdministratorStorageMigrationCleanupValidator =
  ValidatorRules.optionalBody(
    z.object(AdministratorStorageMigrationsSchemas.storageMigrationCleanup()),
  )

export const AdministratorStorageMigrationStartValidator =
  ValidatorRules.optionalBody(
    z.object(AdministratorStorageMigrationsSchemas.storageMigrationStart()),
  )

export type AdministratorStorageMigrationStartInput = z.infer<
  typeof AdministratorStorageMigrationStartValidator
>
