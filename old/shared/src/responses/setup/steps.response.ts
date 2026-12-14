import { DATA_DRIVER } from '../../enums/data-driver.js'
import type { SetupStep } from '../../records/setting.js'
import { z } from '../../validator.js'

/** `GET /setup/status`: where the installation wizard stands. */
export const SetupStepStatusResponse = z.object({
  completed: z.boolean(),
  currentStep: z.custom<SetupStep>().nullable(),
  hasAdmin: z.boolean(),
  steps: z.array(z.custom<SetupStep>()).readonly(),
  /** Mongo always; Postgres only with `DATA_POSTGRES_URL`. Empty without the wizard secret. */
  availableDataDrivers: z.array(z.enum(DATA_DRIVER)).optional(),
  /** The already chosen database, or `null` until the `database` step. */
  dataDriver: z.enum(DATA_DRIVER).nullable().optional(),
  /** Slug of the default workspace; only the `name` step returns it. */
  defaultWorkspace: z.string().nullable().optional(),
})
export type SetupStepStatusResponse = z.infer<typeof SetupStepStatusResponse>
