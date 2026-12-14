import { Service } from 'fastify-decorators'

import TypeGuardService from '#services/type-guard/type-guard.service'

/**
 * The rule about the downloaded package that both sides of the repository need: the
 * install refuses the package with `REPOSITORY_PACKAGE_CARRIES_CODE`, and the publisher
 * marks the catalog item as not installable for the same reason, so the screen
 * does not offer a button that will fail.
 */
@Service()
export default class RepositoryPackageService {
  constructor(private readonly typeGuard: TypeGuardService) {}

  /** Some table of the package declares code in `structure.methods`. */
  carriesMethodCode(pkg: unknown): boolean {
    if (!this.typeGuard.isPlainObject(pkg)) return false
    if (!Array.isArray(pkg.tables)) return false

    for (const table of pkg.tables) {
      if (!this.typeGuard.isPlainObject(table)) continue
      if (!this.typeGuard.isPlainObject(table.structure)) continue

      const methods = table.structure.methods
      if (!this.typeGuard.isPlainObject(methods)) continue

      for (const hook of Object.values(methods)) {
        if (!this.typeGuard.isPlainObject(hook)) continue
        if (typeof hook.code === 'string' && hook.code.trim().length > 0) {
          return true
        }
      }
    }

    return false
  }
}
