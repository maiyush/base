import { ROLE, USER_STATUS } from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import { getInstanceByToken } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import UserMongoRepository from '#repositories/user/user.mongo.repository'
import type {
  UserProvision,
  UserRepository,
} from '#repositories/user/user.repository'
import UserGroupMongoRepository from '#repositories/user-group/user-group.mongo.repository'
import type { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { Env } from '#start/env'

import { TaskLogger } from '../runners/task-logger'

const SALT_ROUNDS = 10

type DemoUser = {
  name: string
  email: string
  password: string
  role: typeof ROLE.ADMINISTRATOR | typeof ROLE.REGISTERED
}

class DemoUsersSeed {
  /**
   * The demo accounts. The password comes from `DEMO_PASSWORD`, not from the file.
   *
   * It was a literal here — `Admin@2026` for an ADMINISTRATOR account. The
   * `DEMO_MODE` flag protected the common case, but turning it on in an installation that serves
   * someone created an administrator with a public credential, and nothing along the way
   * would warn.
   */
  static demoUsers(password: string): DemoUser[] {
    return [
      {
        name: 'Admin Demo',
        email: 'admin@admin.com',
        password,
        role: ROLE.ADMINISTRATOR,
      },
      {
        name: 'Registered Demo',
        email: 'registered@registered.com',
        password,
        role: ROLE.REGISTERED,
      },
    ]
  }

  static async buildAccount(
    user: DemoUser,
    groupBySlug: Record<DemoUser['role'], string>,
  ): Promise<UserProvision> {
    return {
      name: user.name,
      email: user.email,
      password: await bcrypt.hash(user.password, SALT_ROUNDS),
      status: USER_STATUS.ACTIVE,
      group: groupBySlug[user.role],
    }
  }
}

export default async function Seed(): Promise<void> {
  const userGroups = getInstanceByToken<UserGroupRepository>(
    UserGroupMongoRepository,
  )
  // Through the container, like the groups: `this.users` in an ESM module function is
  // `undefined`, and the seeder died with a TypeError with DEMO_MODE on — the
  // bulkWrite's `@ts-expect-error` hid the compile error.
  const users = getInstanceByToken<UserRepository>(UserMongoRepository)
  if (Env.DEMO_MODE !== true) {
    new TaskLogger('Usuários demo').noop('ignorado (DEMO_MODE=false)')
    return
  }

  // The password before any write: stopping midway would leave one of the two
  // accounts created.
  if (Env.DEMO_PASSWORD.length === 0) {
    throw new Error(
      'DEMO_PASSWORD é obrigatória quando DEMO_MODE está ligado: as contas de demonstração não têm senha padrão.',
    )
  }

  const DEMO_USERS = DemoUsersSeed.demoUsers(Env.DEMO_PASSWORD)

  // The demo lives in the **installation**, which is where the system groups are born through
  // `1720448445-user-group.seed.ts`. No workspace is involved: they are
  // created alongside, by whoever wants, and the demo needs none.
  await TenantScope.runInInstallationScope(async () => {
    const [adminGroup, registeredGroup] = await Promise.all([
      userGroups.findActiveIdBySlug(ROLE.ADMINISTRATOR),
      userGroups.findActiveIdBySlug(ROLE.REGISTERED),
    ])

    if (!adminGroup || !registeredGroup) {
      throw new Error(
        'Demo seed: ADMINISTRATOR ou REGISTERED group ausente. Rode 1720448445-user-group.seed.ts antes.',
      )
    }

    const groupBySlug: Record<DemoUser['role'], string> = {
      [ROLE.ADMINISTRATOR]: adminGroup,
      [ROLE.REGISTERED]: registeredGroup,
    }

    const accounts = await Promise.all(
      DEMO_USERS.map((user): Promise<UserProvision> =>
        DemoUsersSeed.buildAccount(user, groupBySlug),
      ),
    )

    await users.provision(accounts)
  })

  new TaskLogger('Usuários demo').ok()
}
