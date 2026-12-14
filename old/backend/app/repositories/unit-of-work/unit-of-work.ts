import type { Either } from '@lowcodejs/shared'

/**
 * The installation unit of work (`domain.md` §6): more than one write, delimited by
 * the use-case without knowing the driver.
 *
 * With the Postgres data driver, `run(work)` commits what `work` wrote when it returns
 * `right`, and undoes it when it returns `left` or throws. Mongo has no transaction
 * (decision #69, a standalone `mongod` refuses it): `work` just runs, and a `left` or a
 * throw does not undo the Mongo writes already made.
 *
 * Nesting `run` inside `run` reuses the outer one: the inner `left` goes back to the
 * caller, and the outer one decides.
 */
export abstract class UnitOfWork {
  abstract run<L, R>(work: () => Promise<Either<L, R>>): Promise<Either<L, R>>
}
