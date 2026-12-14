/**
 * Check of the DI graph.
 *
 * Resolves **every** registered service and checks that no injected field
 * was left `undefined`. It exists because this container's typical failure is silent:
 * when SWC does not emit `design:paramtypes` (import through a barrel, for
 * example), the injection becomes `undefined` and the error only shows up at runtime, far from the
 * cause.
 *
 * Before, the target list was written by hand -- nine names, "the ones with the most edges".
 * It aged silently: a new service with broken injection went through the
 * gate without being looked at, which is exactly the case the gate exists to catch.
 * Now the source is the scan's own registry.
 *
 *   NODE_ENV=test pnpm di:check
 */
import 'reflect-metadata'

import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

export class DiCheck {
  /** The injected fields the container left `undefined`. */
  static missingDependencies(instance: object): string[] {
    return Object.entries(instance)
      .filter(([, value]) => value === undefined)
      .map(([key]) => key)
  }

  static async main(): Promise<void> {
    await DiRegistry.registerDependencies()

    const targets = DiRegistry.registeredServices()
    if (targets.length === 0) {
      writeErr(
        '[erro] nenhum service registrado: a varredura do di-registry nao achou par contrato/implementacao.',
      )
      process.exit(1)
    }

    let failed = 0

    for (const { name, token } of targets) {
      try {
        const instance = getInstanceByToken<object>(token)
        const missing = DiCheck.missingDependencies(instance)

        if (missing.length > 0) {
          writeErr(
            `[erro] ${name}: dependencia undefined em ${missing.join(', ')}`,
          )
          failed += 1
          continue
        }
      } catch (error) {
        let message = String(error)
        if (error instanceof Error) message = error.message
        writeErr(`[erro] ${name}: ${message}`)
        failed += 1
      }
    }

    if (failed > 0) {
      writeErr(
        `\n${failed} de ${targets.length} service(s) com injecao quebrada.`,
      )
      process.exit(1)
    }

    writeOut(`Grafo de DI integro: ${targets.length} services resolvidos.`)
    process.exit(0)
  }
}

// Only as the entry point: the unit spec imports the class without running it.
if (import.meta.main) await DiCheck.main()
