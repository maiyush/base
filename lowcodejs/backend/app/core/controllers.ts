import { join } from 'node:path'

import type { BootstrapConfig } from 'fastify-decorators'

import { logger } from '#core/logger'

import { isDevLog, ModuleScan } from './module-scan'

type Controllers = Extract<
  BootstrapConfig,
  { controllers: unknown[] }
>['controllers']

const controllerPattern = /^(?!.*\.spec\.).*\.controller\.(ts|js)$/

/** The controllers found by folder scan, for the kernel to register. */
export class ControllerLoader {
  /** The `default` of a `*.controller.ts` is the class (the `typeof` of a class is `function`). */
  private static readonly isController = (
    value: unknown,
  ): value is Controllers[number] => {
    return typeof value === 'function'
  }

  private static readonly collectFromRoot = async (
    root: string,
    controllers: Controllers,
    label: string,
  ): Promise<void> => {
    const controllerFiles = await ModuleScan.listModuleFiles(
      root,
      controllerPattern,
      (a, b) => a.localeCompare(b),
    )

    for (const file of controllerFiles) {
      const { default: controller } = await ModuleScan.importModule(
        join(root, file),
      )
      if (!ControllerLoader.isController(controller)) {
        logger.warn(
          `⚠ [controller][${label}] ${file} sem default export, ignorado`,
        )
        continue
      }
      controllers.push(controller)

      if (isDevLog) {
        logger.info(`✓ [controller][${label}] ${file} loaded`)
      }
    }
  }

  // A module, not a service, like `di-registry.ts`: it runs before the container
  // exists. And it reads `Env` (through `module-scan`); making `Env` a service to
  // inject it here would create a cycle.
  static readonly loadControllers = async (): Promise<Controllers> => {
    const controllers: Controllers = []

    await ControllerLoader.collectFromRoot(
      join(process.cwd(), 'app/features'),
      controllers,
      'core',
    )

    await ControllerLoader.collectFromRoot(
      join(process.cwd(), 'app/extensions'),
      controllers,
      'extension',
    )

    if (isDevLog) {
      logger.info(`✓ [controller] ${controllers.length} controllers loaded`)
    }

    return controllers
  }
}

/**
 * Public route marker (`backend.md` §4.10, "deny by default"): every route
 * requires a session, except the one that puts `config: PUBLIC_ROUTE` in the
 * decorator `options`. It is the list of public routes, in one place: the
 * `session-required` hook reads it at runtime and `authz:check` reads it in the
 * code (it becomes `Public` in the baseline). A route with an optional session is
 * also public: the visitor gets in, and the table guard decides what they see.
 */
export const PUBLIC_ROUTE = { public: true } as const
