import { left, right } from '@lowcodejs/shared'
import type { Either, UserMetadataValues } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'

import { UserMetadataGroupMemoryRepository } from '#repositories/user-metadata-group/user-metadata-group.memory.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import type {
  UserMetadataErrors,
  UserMetadataValidateInput,
} from '#services/user-metadata-validator/user-metadata-validator.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

/** What the fake answers to `validate`: the refusal, or the values to store. */
export type UserMetadataOutcome = {
  readonly errors?: UserMetadataErrors
  readonly values?: UserMetadataValues
}

/**
 * The metadata validator for the unit specs of the account actions: it
 * records what it was asked and answers `outcome` (the stored values by
 * default). The rules themselves have their own spec
 * (`user-metadata-validator.unit.spec.ts`).
 */
export class UserMetadataValidatorFake {
  readonly asked: UserMetadataValidateInput[] = []

  constructor(private readonly outcome: UserMetadataOutcome = {}) {}

  validate(
    input: UserMetadataValidateInput,
  ): Promise<Either<UserMetadataErrors, UserMetadataValues>> {
    this.asked.push(input)
    if (this.outcome.errors) return Promise.resolve(left(this.outcome.errors))
    return Promise.resolve(right(this.outcome.values ?? input.current))
  }

  known(values: UserMetadataValues): UserMetadataValues {
    return values
  }

  expose<T extends { readonly metadata: UserMetadataValues }>(
    accounts: ReadonlyArray<T>,
  ): Promise<T[]> {
    return Promise.resolve([...accounts])
  }
}

/**
 * The two collaborators the account actions take for the metadata: the fake
 * validator and an empty group repository. `fake` is kept by the spec that
 * reads what was asked.
 */
export function metadataMocks(
  fake: UserMetadataValidatorFake = new UserMetadataValidatorFake(),
): ServiceMock[] {
  return [
    provide(UserMetadataValidatorService, fake),
    provide(
      UserMetadataGroupRepository,
      MemoryWorld.compose(UserMetadataGroupMemoryRepository),
    ),
  ]
}
