import { AREA_CAPABILITY, ROLE, TABLE_PERMISSION } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import WorkspaceMemberMongoRepository from '#repositories/workspace-member/workspace-member.mongo.repository'
import type { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  signIn,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { seedAccountMetadataGroup } from '#tests/user-metadata-group-fixtures'
import {
  createUsersManager,
  installationGroup,
  membershipOf,
  permissionBySlug,
  seedUser,
  seedUserGroup,
} from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Create Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.workspaceMembers)
    await stores.workspaces.collection().deleteMany({ isDefault: true })
  })

  describe('POST /users', () => {
    it('must create the user successfully', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      const group = await seedUserGroup({
        name: 'Customer',
        slug: 'customer',
        permissions,
      })

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', cookies)
        .send({
          name: 'New User',
          email: 'newuser@example.com',
          password: 'S3nha@123A',
          group: group._id.toString(),
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('New User')
      expect(response.body.email).toBe('newuser@example.com')
      // What the controller merges (the actor) is not an account field.
      expect(response.body).not.toHaveProperty('actorUserId')
    })

    it('the e-mail of an account in the trash answers 409, not 500', async () => {
      // The email_unique index is total; the check filtered the trash and the
      // insert blew up with E11000.
      const { cookies, permissions } = await createAuthenticatedUser()
      const { group } = await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'Antigo',
        email: 'antigo@example.com',
        password: 'x',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', cookies)
        .send({
          name: 'Novo',
          email: 'antigo@example.com',
          password: 'S3nha@123A',
          group: group._id.toString(),
        })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_ALREADY_EXISTS')
      expect(response.body.errors.email).toContain('lixeira')
    })

    // The guard compared the slug of the requested group; a custom group that reaches
    // ADMINISTRATOR through the `encompasses` closure grants the same authority and
    // slipped through.
    it('must refuse a group that reaches ADMINISTRATOR through the closure', async () => {
      await createAuthenticatedUser()
      const actor = await createUsersManager()

      const administrator = await installationGroup(ROLE.ADMINISTRATOR)
      // `ladderGroup` asks for an id as text; here `encompasses` carries the raw `_id`.
      const ladder = await TenantScope.runInInstallationScope(() =>
        stores.userGroups.create({
          name: 'Escada',
          slug: 'escada',
          permissions: [],
          encompasses: [administrator._id],
        }),
      )

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', actor.cookies)
        .send({
          name: 'Escalada',
          email: 'escalada@example.com',
          password: 'S3nha@123A',
          group: ladder._id.toString(),
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_ASSIGN_PRIVILEGED_GROUP')
    })

    // The actor picks e-mail and password of the new account, so a
    // custom group with a capability the actor lacks was an escalation.
    it('refuses a custom group with a capability the actor does not hold', async () => {
      await createAuthenticatedUser()
      const actor = await createUsersManager()
      const settings = await permissionBySlug(AREA_CAPABILITY.MANAGE_SETTINGS)
      const group = await TenantScope.runInInstallationScope(() =>
        stores.userGroups.create({
          name: 'Configuracoes',
          slug: 'configuracoes',
          permissions: [settings._id],
        }),
      )

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', actor.cookies)
        .send({
          name: 'Cumplice',
          email: 'cumplice@example.com',
          password: 'S3nha@123A',
          group: group._id.toString(),
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
      expect(
        await stores.users
          .collection()
          .findOne({ email: 'cumplice@example.com' }),
      ).toBeNull()
    })

    it('a users manager still creates a REGISTERED account', async () => {
      await createAuthenticatedUser()
      const actor = await createUsersManager()
      const registered = await installationGroup(ROLE.REGISTERED)

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', actor.cookies)
        .send({
          name: 'Comum',
          email: 'comum@example.com',
          password: 'S3nha@123A',
          group: registered._id.toString(),
        })

      expect(response.statusCode).toBe(201)
    })
  })
  describe('POST /users on the installation plan', () => {
    async function installationRegistered(): Promise<string> {
      const group = await installationGroup(ROLE.REGISTERED)
      return group._id.toString()
    }

    it('enters as a member of the default environment and shows up in its lookup', async () => {
      const { cookies } = await createAuthenticatedUser()
      const workspace = await stores.workspaces.create({
        name: 'Padrão da instalação',
        slug: 'padrao-instalacao',
        dataDatabase: 'padrao_instalacao_data',
        storagePrefix: 'padrao-instalacao/',
        owner: new ObjectId(),
        isDefault: true,
      })
      const workspaceId = workspace._id.toString()

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', cookies)
        .send({
          name: 'Sem Header',
          email: 'sem-header@example.com',
          password: 'S3nha@123A',
          group: await installationRegistered(),
        })

      expect(response.statusCode).toBe(201)
      const userId = response.body._id

      const membership = await membershipOf(workspaceId, userId)
      // The membership group is the environment's REGISTERED copy, not the
      // installation's.
      const group = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        orFail(
          stores.userGroups
            .collection()
            .findOne({ _id: String(membership.groups[0]) }),
        ),
      )
      expect(String(group.workspace)).toBe(workspaceId)
      expect(group.slug).toBe(ROLE.REGISTERED)

      const lookup = await supertest(kernel.server)
        .get('/users/lookup')
        .set('Cookie', cookies)
        .set('x-workspace', 'padrao-instalacao')

      expect(lookup.statusCode).toBe(200)
      const ids = lookup.body.data.map((item: { _id: string }) => item._id)
      expect(ids).toContain(userId)
    })

    it('deletes the account when the membership insert fails', async () => {
      const { cookies } = await createAuthenticatedUser()
      await stores.workspaces.create({
        name: 'Padrão da instalação',
        slug: 'padrao-compensacao',
        dataDatabase: 'padrao_compensacao_data',
        storagePrefix: 'padrao-compensacao/',
        owner: new ObjectId(),
        isDefault: true,
      })
      const group = await installationRegistered()

      const failing = vi
        .spyOn(
          getInstanceByToken<WorkspaceMemberRepository>(
            WorkspaceMemberMongoRepository,
          ),
          'enroll',
        )
        .mockRejectedValueOnce(new Error('enroll failed on purpose'))
      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', cookies)
        .send({
          name: 'Sem Membership',
          email: 'sem-membership@example.com',
          password: 'S3nha@123A',
          group,
        })
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('ADMINISTRATOR_USER_CREATE_ERROR')
      expect(
        await stores.users
          .collection()
          .countDocuments({ email: 'sem-membership@example.com' }),
      ).toBe(0)
    })

    it('without a default environment creates the account without membership', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/users')
        .set('Cookie', cookies)
        .send({
          name: 'Sem Padrao',
          email: 'sem-padrao@example.com',
          password: 'S3nha@123A',
          group: await installationRegistered(),
        })

      expect(response.statusCode).toBe(201)
      const count = await stores.workspaceMembers
        .collection()
        .countDocuments({ user: response.body._id })
      expect(count).toBe(0)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('answers 404 GROUP_NOT_FOUND for a group of another workspace', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const foreign = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () =>
        orFail(stores.userGroups.collection().findOne({ slug: 'ADMIN_BETA' })),
    )

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Grupo alheio',
        email: 'grupo-alheio@example.com',
        password: 'S3nha@123A',
        group: foreign._id.toString(),
      })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('GROUP_NOT_FOUND')
  })

  it('an account created inside an environment is born a member of it, and only of it', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const group = await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      orFail(
        stores.userGroups.collection().findOne({
          slug: `ADMIN_${alpha.workspace.slug.toUpperCase()}`,
        }),
      ),
    )

    const created = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Nascido em Alpha',
        email: `nascido-alpha-${Date.now()}@example.com`,
        password: 'S3nha@123A',
        group: group._id.toString(),
      })

    expect(created.statusCode).toBe(201)

    const membership = await stores.workspaceMembers.collection().findOne({
      workspace: alpha.workspace._id,
      user: created.body._id,
    })
    expect(membership).not.toBeNull()

    const fromBeta = await supertest(kernel.server)
      .get('/users/paginated')
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    const emails = fromBeta.body.data.map(
      (user: { email: string }) => user.email,
    )
    expect(emails).not.toContain(created.body.email)
  })

  /**
   * `user.group`/`user.groups` only reference an **installation** group; the
   * authority inside an environment lives in `WorkspaceMember.groups`.
   *
   * The invariant was not enforced: `POST /users` and `PATCH /users/:id` from inside
   * an environment stored the scoped id on the account, and a batch of migrations
   * since removed did the same in bulk. The effect is silent — `instanceClosure`
   * resolves the closure in `workspace: null`, the scoped id does not show up in the map and the
   * closure comes back `[]`, without an error and without a log, denying every guard that depends on it.
   */
  it('an account created inside an environment keeps an installation group', async () => {
    const { alpha } = await makeIsolationPair()

    const workspaceGroup = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        orFail(
          stores.userGroups.collection().findOne({
            slug: `ADMIN_${alpha.workspace.slug.toUpperCase()}`,
          }),
        ),
    )

    const created = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Conta de Alpha',
        email: `conta-alpha-${Date.now()}@example.com`,
        password: 'S3nha@123A',
        group: workspaceGroup._id.toString(),
      })

    expect(created.statusCode).toBe(201)

    const stored = await orFail(
      stores.users.collection().findOne({ _id: created.body._id }),
    )
    // Without `hydrate` the group is the raw reference, not the populated document.
    const accountGroupId = String(stored.group)

    // Visible in the installation plane is the test: the `ScopedCollection` filter
    // there is `workspace: null`, so finding it proves the group is from there.
    const fromInstallation = await TenantScope.runInInstallationScope(() =>
      stores.userGroups.collection().findOne({ _id: accountGroupId }),
    )

    expect(fromInstallation).not.toBeNull()
    expect(accountGroupId).not.toBe(workspaceGroup._id.toString())

    // The chosen group was not lost: it became authority in the environment.
    const membership = await membershipOf(alpha.workspace._id, created.body._id)

    expect(
      (await stores.workspaceMembers.toEntity(membership)).groups.map((group) =>
        String(group._id),
      ),
    ).toContain(workspaceGroup._id.toString())
  })
})

/**
 * Audit 2026-10-26, Top 12: inside a workspace the chosen "Group" looked like it
 * became additional, with the account receiving REGISTERED (which brings
 * CREATE_ROW). The account stays REGISTERED **on the installation**; in the
 * workspace only the membership holds, so a read-only group creates a
 * read-only user there.
 */
describe('E2E Group chosen inside an environment', () => {
  beforeEach(resetIsolationSuite)

  it('a read-only group gives read only in the environment, without the CREATE_ROW of REGISTERED', async () => {
    const { alpha } = await makeIsolationPair()
    const [viewTable, viewRow] = await Promise.all([
      permissionBySlug(TABLE_PERMISSION.VIEW_TABLE),
      permissionBySlug(TABLE_PERMISSION.VIEW_ROW),
    ])
    const readOnly = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        seedUserGroup({
          name: 'Leitor',
          slug: 'LEITOR',
          permissions: [viewTable._id.toString(), viewRow._id.toString()],
        }),
    )
    const email = `leitor-${Date.now()}@example.com`

    const created = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Leitor de Alpha',
        email,
        password: 'S3nha@123A',
        group: readOnly._id.toString(),
      })
    expect(created.statusCode).toBe(201)

    const cookies = await signIn(email, 'S3nha@123A', { throwOnFail: true })
    const profile = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(profile.statusCode).toBe(200)
    expect(profile.body.capabilities).toContain(TABLE_PERMISSION.VIEW_ROW)
    expect(profile.body.capabilities).not.toContain(TABLE_PERMISSION.CREATE_ROW)
  })
})

describe('E2E User Create refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.workspaceMembers)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, permissions } = await createAuthenticatedUser()
    const group = await seedUserGroup({ slug: 'customer', permissions })

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Sem email',
        email: 'nao-e-email',
        password: 'S3nha@123A',
        group: group._id.toString(),
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('email')
    expect(
      await stores.users.collection().countDocuments({ name: 'Sem email' }),
    ).toBe(0)
  })

  it('answers 403 to whom lacks MANAGE_USERS and writes nothing', async () => {
    const { permissions } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const group = await seedUserGroup({ slug: 'customer', permissions })

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', outsider.cookies)
      .send({
        name: 'Intruso',
        email: 'intruso@example.com',
        password: 'S3nha@123A',
        group: group._id.toString(),
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'intruso@example.com' }),
    ).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).post('/users').send({
      name: 'Anonimo',
      email: 'anonimo@example.com',
      password: 'S3nha@123A',
    })

    expect(response.statusCode).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('answers 404 GROUP_NOT_FOUND for a group that does not exist and writes nothing', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Sem grupo',
        email: 'sem-grupo@example.com',
        password: 'S3nha@123A',
        group: new ObjectId().toString(),
      })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('GROUP_NOT_FOUND')
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'sem-grupo@example.com' }),
    ).toBe(0)
  })

  it.each([
    ['sem grupo', { email: 'sem-campo@example.com', password: 'S3nha@123A' }],
    [
      'senha fraca',
      { email: 'fraca@example.com', password: 'Senha123', group: 'GROUP' },
    ],
  ])('answers 422 VALIDATION_ERROR %s', async (_label, body) => {
    const { cookies, permissions } = await createAuthenticatedUser()
    const group = await seedUserGroup({ slug: 'customer', permissions })
    const payload = { name: 'X', ...body }
    if ('group' in payload) payload.group = group._id.toString()

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send(payload)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

describe('E2E User Create Controller > metadata', () => {
  beforeEach(async () => {
    await resetSuite(stores.workspaceMembers, stores.userMetadataGroups)
    await stores.workspaces.collection().deleteMany({ isDefault: true })
  })

  async function manager(): Promise<{
    readonly cookies: string[]
    readonly group: string
  }> {
    const { cookies, permissions } = await createAuthenticatedUser()
    const group = await seedUserGroup({
      name: 'Customer',
      slug: 'customer',
      permissions,
    })
    return { cookies, group: group._id.toString() }
  }

  it('stores the valid metadata and answers it', async () => {
    const { cookies, group } = await manager()
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Com Dados',
        email: 'com-dados@example.com',
        password: 'S3nha@123A',
        group,
        metadata: {
          dados: { cpf: '529.982.247-25', departamento: 'TI', intruso: 'x' },
        },
      })

    expect(response.statusCode).toBe(201)
    // The row payload validator stores the value without the mask.
    expect(response.body.metadata).toEqual({
      dados: { cpf: '52998224725', departamento: 'TI' },
    })
  })

  it('answers 422 for an invalid CPF and does not create the account', async () => {
    const { cookies, group } = await manager()
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Sem Cpf',
        email: 'cpf-ruim@example.com',
        password: 'S3nha@123A',
        group,
        metadata: { dados: { cpf: '111.111.111-11' } },
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.errors).toHaveProperty(['metadata.dados.cpf'])
    expect(
      await stores.users
        .collection()
        .findOne({ email: 'cpf-ruim@example.com' }),
    ).toBeNull()
  })

  it('asks for the required field even with no metadata in the body', async () => {
    const { cookies, group } = await manager()
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .post('/users')
      .set('Cookie', cookies)
      .send({
        name: 'Sem Corpo',
        email: 'sem-corpo@example.com',
        password: 'S3nha@123A',
        group,
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.errors).toHaveProperty(['metadata.dados.cpf'])
  })
})
