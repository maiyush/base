import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'

import { injectablesHolder } from 'fastify-decorators'

import { logger } from '#core/logger'

import type { ModuleNamespace } from './module-scan'
import { isDevLog, ModuleScan } from './module-scan'

/**
 * Dynamic dependency registration (Contract -> Implementation).
 *
 * Mirrors `controllers.ts`: scans the filesystem instead of keeping a manual
 * list. Single convention (`backend-fastify.md` §3): for each
 * `<base>.contract.ts` the scanner pairs it with `<base>.service.ts`:
 *
 *   - Contract  = named export `<Base>Contract` (abstract class)
 *   - Impl      = `export default` of the sibling file `<base>.service.ts`
 *
 * A contract only exists for external I/O (`solid.md` §2): a service without I/O is
 * a concrete `@Service()`, resolved by its own class, and does not go through here.
 * The impl is *derived* from the contract base, not guessed by exclusion.
 * To swap the implementation, swap the `<base>.service.ts` file.
 *
 * Repository (`backend-fastify.md` §3): `app/repositories/<e>/<e>.repository.ts`
 * holds the `abstract class <E>Repository`, paired with the `export default`
 * of `<e>.mongo.repository.ts`. The `.memory.repository.ts` beside it is the
 * unit-test implementation and is never registered.
 *
 * Unit of work (`domain.md` §6): `app/repositories/unit-of-work/unit-of-work.ts`
 * holds the `abstract class UnitOfWork`, paired with the `export default` of
 * `unit-of-work.mongo.ts`; `unit-of-work.memory.ts` is the unit-test one.
 */

const CONTRACT_PATTERN = {
  contract: /\.contract\.(ts|js)$/,
  repository: /\.repository\.(ts|js)$/,
  unitOfWork: /(^|\/)unit-of-work\.(ts|js)$/,
} as const

type Kind = keyof typeof CONTRACT_PATTERN

/** The implementation file of each kind, from the contract's base name. */
const IMPLEMENTATION_SUFFIX = {
  contract: '.service.$1',
  repository: '.mongo.repository.$1',
  unitOfWork: '$1unit-of-work.mongo.$2',
} as const satisfies Record<Kind, string>

/** The contract's class name, from the file's base name. */
const CONTRACT_NAME_SUFFIX = {
  contract: 'Contract',
  repository: 'Repository',
  unitOfWork: 'UnitOfWork',
} as const satisfies Record<Kind, string>

/** Implementation files that end like a contract and are not one. */
const NOT_A_CONTRACT = /\.(mongo|memory)\.repository\.(ts|js)$/

/**
 * A class as the container sees it: constructible, with arguments only it
 * knows how to resolve. It is the type `getInstanceByToken` accepts.
 */
type Injectable = new (...args: never[]) => object

/** The container wiring: each contract bound to its implementation, scanned by convention at boot. */
export class DiRegistry {
  /**
   * The file's contract, chosen by the **expected name** and not by the first
   * export that matches the pattern.
   *
   * `storage.contract.ts` exports two: `StorageDriverContract`
   * (what every driver honours) and `StorageContract` (the facade). With
   * "first that matches", which one got registered depended on the order in which
   * the transpiler emits the exports — and it **changes between transpilers**. Under
   * SWC the facade came out, under the e2e suite's Vite/oxc the driver contract came
   * out, and then `StorageContract` did not exist as a token: the 84 specs died at
   * the kernel import, in `getInstanceByToken`, and no check caught it because the
   * Node path registered the right one.
   *
   * Now the name comes from the file itself: `storage-config.contract.ts` ->
   * `StorageConfigContract`. Without an exact match, it falls back to the only
   * candidate; with several candidates and no match, it **warns and skips**, instead
   * of drawing lots.
   */
  /** Module export that is a class (the `typeof` of a class is `function`). */
  private static readonly isInjectable = (
    value: unknown,
  ): value is Injectable => {
    return typeof value === 'function'
  }

  private static readonly pickContract = (
    module: ModuleNamespace,
    relative: string,
    kind: Kind,
  ): Injectable | undefined => {
    const contractPattern = CONTRACT_PATTERN[kind]
    const suffix = CONTRACT_NAME_SUFFIX[kind]
    const candidates = Object.values(module).filter(
      (value): value is Injectable =>
        DiRegistry.isInjectable(value) && value.name.endsWith(suffix),
    )

    if (candidates.length <= 1) return candidates[0]

    const base = basename(relative).replace(contractPattern, '')
    const expected =
      base
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('') + suffix

    const exact = candidates.find((value) => value.name === expected)
    if (exact) return exact

    logger.warn(
      `⚠ [di] ${relative} exporta ${candidates.length} contratos e nenhum se chama ` +
        `${expected}; nenhum registrado. Renomeie ou mova o excedente.`,
    )

    return undefined
  }

  private static readonly registerFromRoot = async (
    root: string,
    kind: Kind,
  ): Promise<number> => {
    const contractPattern = CONTRACT_PATTERN[kind]
    const contractFiles = (
      await ModuleScan.listModuleFiles(root, contractPattern, (a, b) =>
        a.localeCompare(b),
      )
    ).filter((file) => !NOT_A_CONTRACT.test(file))

    let registered = 0

    for (const file of contractFiles) {
      const relative = file
      const implPath = join(
        root,
        relative.replace(contractPattern, IMPLEMENTATION_SUFFIX[kind]),
      )

      if (!existsSync(implPath)) {
        logger.warn(`⚠ [di][${kind}] impl ausente para ${relative}, ignorado`)
        continue
      }

      const contractModule = await ModuleScan.importModule(join(root, relative))
      const Contract = DiRegistry.pickContract(contractModule, relative, kind)

      const Implementation = (await ModuleScan.importModule(implPath)).default

      if (!Contract || !DiRegistry.isInjectable(Implementation)) {
        logger.warn(
          `⚠ [di][${kind}] par incompleto em ${relative} (contract ou default export ausente), ignorado`,
        )
        continue
      }

      injectablesHolder.injectService(Contract, Implementation)
      registered += 1
      registeredPairs.push({ name: Contract.name, token: Implementation })

      if (isDevLog) {
        logger.info(
          `✓ [di][${kind}] ${Contract.name} -> ${Implementation.name}`,
        )
      }
    }

    return registered
  }

  static readonly registeredServices = (): Array<{
    name: string
    token: Injectable
  }> => {
    return [...registeredPairs]
  }

  /**
   * The policies (`app/policies/<entity>.policy.ts`): concrete class, without a
   * contract (`solid.md` §2), resolved by its own token. They enter the list so
   * `di:check` builds each one through the container, like the services.
   */
  private static readonly registerPolicies = async (
    root: string,
  ): Promise<number> => {
    const files = await ModuleScan.listModuleFiles(
      root,
      /\.policy\.(ts|js)$/,
      (a, b) => a.localeCompare(b),
    )

    let registered = 0
    for (const file of files) {
      const Policy = (await ModuleScan.importModule(join(root, file))).default
      if (!DiRegistry.isInjectable(Policy)) {
        logger.warn(
          `⚠ [di][policy] ${file} sem default export de classe, ignorado`,
        )
        continue
      }
      registeredPairs.push({ name: Policy.name, token: Policy })
      registered += 1
      if (isDevLog) logger.info(`✓ [di][policy] ${Policy.name}`)
    }
    return registered
  }

  /**
   * The concrete services (`solid.md` §2: no I/O, no contract), resolved
   * by their own class. The container builds them without registration; they enter
   * the list only so `di:check` verifies their graph too.
   */
  private static readonly registerConcreteServices = async (
    root: string,
  ): Promise<number> => {
    const files = await ModuleScan.listModuleFiles(
      root,
      /\.service\.(ts|js)$/,
      (a, b) => a.localeCompare(b),
    )

    let registered = 0
    for (const file of files) {
      const contract = join(
        root,
        file.replace(/\.service\.(ts|js)$/, '.contract.$1'),
      )
      if (existsSync(contract)) continue
      const Concrete = (await ModuleScan.importModule(join(root, file))).default
      if (!DiRegistry.isInjectable(Concrete)) continue
      registeredPairs.push({ name: Concrete.name, token: Concrete })
      registered += 1
    }
    return registered
  }

  static readonly registerDependencies = async (): Promise<void> => {
    const roots: Array<{ root: string; kinds: Kind[] }> = [
      {
        root: join(process.cwd(), 'app/services'),
        kinds: ['contract'],
      },
      {
        root: join(process.cwd(), 'app/repositories'),
        kinds: ['repository', 'unitOfWork'],
      },
      // Hooks (`architecture.md` §3.1: `<name>.contract.ts` + `<name>.service.ts`)
      // and extensions stay in their directories; the convention is the same, only
      // the root changes. Middleware is concrete, without a contract (`backend-fastify.md` §1).
      {
        root: join(process.cwd(), 'app/hooks'),
        kinds: ['contract'],
      },
      // An extension repeats the tree inside itself (`architecture.md` §3.1):
      // its repositories pair the same way, from `<id>/repositories/`.
      {
        root: join(process.cwd(), 'app/extensions'),
        kinds: ['contract', 'repository'],
      },
    ]

    let total = 0

    for (const { root, kinds } of roots) {
      for (const kind of kinds) {
        total += await DiRegistry.registerFromRoot(root, kind)
      }
    }

    total += await DiRegistry.registerPolicies(
      join(process.cwd(), 'app/policies'),
    )
    total += await DiRegistry.registerConcreteServices(
      join(process.cwd(), 'app/services'),
    )
    total += await DiRegistry.registerConcreteServices(
      join(process.cwd(), 'app/extensions'),
    )

    if (isDevLog) {
      logger.info(`✓ [di] ${total} dependências registradas`)
    }
  }
}

/**
 * Every contract -> implementation pair the scan registered.
 *
 * It exists so `di:check` verifies the **whole** graph instead of a hand-written
 * list of names: the list aged silently, and a new service with broken
 * injection passed the gate without being looked at.
 */
const registeredPairs: Array<{ name: string; token: Injectable }> = []
