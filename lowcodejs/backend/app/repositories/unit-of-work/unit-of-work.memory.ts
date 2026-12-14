import type { Either } from '@lowcodejs/shared'

import { UnitOfWork } from './unit-of-work'

/**
 * The unit of work of the unit specs, without a database: it only runs `work`
 * (`domain.md` §6). The rollback is proven by the e2e, against the replica set.
 */
export class MemoryUnitOfWork extends UnitOfWork {
  async run<L, R>(work: () => Promise<Either<L, R>>): Promise<Either<L, R>> {
    return work()
  }
}
