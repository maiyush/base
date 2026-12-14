import { AREA_CAPABILITY, ROLE, USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores, orFail } from '#tests/stores-fixtures'
import { seedAccountMetadataGroup } from '#tests/user-metadata-group-fixtures'
import {
  createUsersManager,
  installationGroup,
  permissionBySlug,
  seedUserGroup,
  membershipOf,
} from '#tests/user-seed-fixtures'
import {
  createWorkspaceOnlyAccount,
  joinWorkspace,
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Update Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/:_id', () => {
    it('must update the user successfully', async () => {
      const { cookies, user, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({
        name: 'Customer',
        slug: 'customer',
        permissions,
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${user._id}`)
        .set('Cookie', cookies)
        .send({
          name: 'Updated Name',
          email: user.email,
          group: group._id.toString(),
          password: 'S3nha@123A',
          status: USER_STATUS.ACTIVE,
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Updated Name')
    })

    it('deactivating the account ends its session for good', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })

      const before = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', target.cookies)
      expect(before.statusCode).toBe(200)

      await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ status: USER_STATUS.INACTIVE })
        .expect(200)

      await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ status: USER_STATUS.ACTIVE })
        .expect(200)

      // While only the password change incremented the generation, the token issued
      // before the deactivation became fully valid again on reactivation: deactivating
      // suspended the session instead of ending it.
      const after = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', target.cookies)

      expect(after.statusCode).toBe(401)
    })

    it('the e-mail of an account in the trash returns 409, and not the index 500', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
        email: 'alvo-email@lowcodejs.test',
      })
      const trashed = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
        email: 'na-lixeira@lowcodejs.test',
      })
      await stores.users
        .collection()
        .updateOne(
          { _id: trashed.user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ email: 'na-lixeira@lowcodejs.test' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_ALREADY_EXISTS')
    })

    it('answers 409 USER_ALREADY_EXISTS for the e-mail of another active account', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ email: master.user.email })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_ALREADY_EXISTS')
    })

    it('a password change brings down the session and the new password gets in', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ password: 'Troca@Senha123' })

      expect(response.statusCode).toBe(200)
      expect(response.body.password).toBeUndefined()
      const old = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', target.cookies)
      expect(old.statusCode).toBe(401)
      const signIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: target.user.email, password: 'Troca@Senha123' })
      expect(signIn.statusCode).toBe(204)
    })

    it('a deactivated account gets 401 USER_INACTIVE on sign-in', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ status: USER_STATUS.INACTIVE })

      expect(response.statusCode).toBe(200)
      expect(response.body.status).toBe(USER_STATUS.INACTIVE)
      const signIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: target.user.email, password: 'password123' })
      expect(signIn.statusCode).toBe(401)
      expect(signIn.body.code).toBe('USER_INACTIVE')
    })

    // `''` becomes `null`, and the update refuses `null` (`backend.md` §4.4).
    it('an empty name answers 422 and the name stays', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
        name: 'Nome Original',
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ name: '' })

      expect(response.statusCode).toBe(422)
      expect(response.body.errors).toHaveProperty('name')
      const stored = await supertest(kernel.server)
        .get(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
      expect(stored.body.name).toBe('Nome Original')
    })

    it.each([
      ['status desconhecido', 'TARGET', { status: 'BLOQUEADO' }],
      ['id malformado', 'abc', { name: 'x' }],
    ])('answers 422 VALIDATION_ERROR for %s', async (_label, id, body) => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })
      const path = id.replace('TARGET', target.user._id)

      const response = await supertest(kernel.server)
        .patch(`/users/${path}`)
        .set('Cookie', master.cookies)
        .send(body)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('answers 404 USER_NOT_FOUND for an id that does not exist and for a trashed account', async () => {
      const master = await createAuthenticatedUser()
      const trashed = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })
      await stores.users
        .collection()
        .updateOne(
          { _id: trashed.user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      for (const id of ['0'.repeat(24), trashed.user._id]) {
        const response = await supertest(kernel.server)
          .patch(`/users/${id}`)
          .set('Cookie', master.cookies)
          .send({ name: 'x' })

        expect(response.statusCode).toBe(404)
        expect(response.body.code).toBe('USER_NOT_FOUND')
      }
    })

    it('answers 404 GROUP_NOT_FOUND for a group that does not exist', async () => {
      const master = await createAuthenticatedUser()
      const target = await createAuthenticatedUserInGroup({
        groupSlug: 'CONSULTA',
        groupName: 'Consulta',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
        .send({ group: '0'.repeat(24) })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    // C8: without the guard on the target's privilege, `MANAGE_USERS` resets the
    // MASTER password and becomes MASTER on the next sign-in.
    it('must refuse a patch of a privileged account by whoever is not MASTER', async () => {
      const master = await createAuthenticatedUser()
      const actor = await createUsersManager()

      const before = await stores.users
        .collection()
        .findOne({ _id: master.user._id })

      const response = await supertest(kernel.server)
        .patch(`/users/${master.user._id}`)
        .set('Cookie', actor.cookies)
        .send({ password: 'S3nha@123A' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_UPDATE_PRIVILEGED_USER')

      const after = await stores.users
        .collection()
        .findOne({ _id: master.user._id })
      expect(after?.password).toBe(before?.password)
    })

    // The same closure as `create`: a custom group that reaches MASTER through
    // `encompasses` is MASTER, and the direct slug comparison did not see that.
    it('must refuse a group that reaches MASTER through the closure', async () => {
      await createAuthenticatedUser()
      const actor = await createUsersManager()

      const master = await installationGroup(ROLE.MASTER)
      // `ladderGroup` asks for an id as text; here `encompasses` carries the raw `_id`.
      const ladder = await TenantScope.runInInstallationScope(() =>
        stores.userGroups.create({
          name: 'Escada',
          slug: 'escada',
          permissions: [],
          encompasses: [master._id],
        }),
      )
      // The target is born in a regular group: target privilege is the C8 guard, and
      // here what is measured is the assignment of the group that climbs through the closure.
      const plain = await TenantScope.runInInstallationScope(() =>
        stores.userGroups.create({
          name: 'Comum',
          slug: 'comum',
          permissions: [],
        }),
      )
      const target = await stores.users.create({
        name: 'Alvo',
        email: 'alvo@example.com',
        password: 'hash',
        status: USER_STATUS.ACTIVE,
        group: plain._id,
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target._id.toString()}`)
        .set('Cookie', actor.cookies)
        .send({ group: ladder._id.toString() })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_ASSIGN_PRIVILEGED_GROUP')
    })

    // Custom groups never reach MASTER/ADMINISTRATOR, so the
    // privileged check let any of them through, whatever it granted.
    it('refuses to give itself a custom group with a capability it lacks', async () => {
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
        .patch(`/users/${actor.user._id}`)
        .set('Cookie', actor.cookies)
        .send({ groups: [group._id.toString()] })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
      const after = await stores.users
        .collection()
        .findOne({ _id: actor.user._id })
      expect((after?.groups ?? []).map(String)).not.toContain(
        group._id.toString(),
      )
    })

    it('still saves an account that keeps the groups it already has', async () => {
      await createAuthenticatedUser()
      const actor = await createUsersManager()
      const manager = await installationGroup(ROLE.MANAGER)
      const target = await stores.users.create({
        name: 'Gerente',
        email: 'gerente@example.com',
        password: 'hash',
        status: USER_STATUS.ACTIVE,
        group: manager._id,
      })

      // The form echoes the current group: not a grant.
      const response = await supertest(kernel.server)
        .patch(`/users/${target._id.toString()}`)
        .set('Cookie', actor.cookies)
        .send({ name: 'Gerente Novo', group: manager._id.toString() })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Gerente Novo')
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('changing the group through the user screen is refused inside an environment', async () => {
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
        name: 'Alvo da troca',
        email: `troca-alpha-${Date.now()}@example.com`,
        password: 'S3nha@123A',
        group: workspaceGroup._id.toString(),
      })

    expect(created.statusCode).toBe(201)

    const groupBefore = String(
      (
        await orFail(
          stores.users.collection().findOne({ _id: created.body._id }),
        )
      ).group,
    )

    // A second environment group, without any capability: the target is demoted,
    // and alpha.member stays the administrator, so the last-admin guard
    // does not fire.
    const nextGroup = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        stores.userGroups.create({
          name: 'Leitor Alpha',
          slug: 'READER_ALPHA',
          permissions: [],
        }),
    )

    // This route is not the authority over the environment groups: the form is
    // seeded from the account's **installation** groups, so inside an
    // environment the selects render empty and the payload arrives with a single
    // id. Applying that deleted the other groups of the membership — groups the
    // operator never saw. Refusing is the only honest outcome; whoever swaps is
    // `PATCH /workspaces/:id/members/:userId/groups`, which receives the whole
    // set.
    const updated = await supertest(kernel.server)
      .patch(`/users/${created.body._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ group: nextGroup._id.toString() })

    expect(updated.statusCode).toBe(409)
    expect(updated.body.code).toBe('WORKSPACE_MEMBER_GROUPS_READONLY')

    // Nothing changed: neither the authority in the environment, nor the account group.
    const membership = await membershipOf(alpha.workspace._id, created.body._id)

    expect(
      (await stores.workspaceMembers.toEntity(membership)).groups.map((group) =>
        String(group._id),
      ),
    ).toEqual([workspaceGroup._id.toString()])

    const after = await orFail(
      stores.users.collection().findOne({ _id: created.body._id }),
    )
    expect(String(after.group)).toBe(groupBefore)
  })

  it('editing from inside an environment returning the account group is not 404', async () => {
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
        name: 'Alvo do eco',
        email: `eco-alpha-${Date.now()}@example.com`,
        password: 'S3nha@123A',
        group: workspaceGroup._id.toString(),
      })

    expect(created.statusCode).toBe(201)

    // It is **this** that the screen sends: the form pre-fills `group` with
    // `data.group._id`, which after the invariant is always an installation
    // id. Validating it in the environment plane answered 404 and left
    // every user uneditable from inside an environment.
    const accountGroupId = String(created.body.group._id)

    const updated = await supertest(kernel.server)
      .patch(`/users/${created.body._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Renomeado', group: accountGroupId })

    expect(updated.statusCode).toBe(200)
    expect(updated.body.name).toBe('Renomeado')

    // An echo is not an authority change: the membership stays as it was.
    const membership = await membershipOf(alpha.workspace._id, created.body._id)

    expect(
      (await stores.workspaceMembers.toEntity(membership)).groups.map((group) =>
        String(group._id),
      ),
    ).toEqual([workspaceGroup._id.toString()])
  })

  it('does not accept an environment group on the account through the installation plane', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { alpha } = await makeIsolationPair()

    const scoped = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        orFail(
          stores.userGroups.collection().findOne({
            slug: `ADMIN_${alpha.workspace.slug.toUpperCase()}`,
          }),
        ),
    )

    // Without `x-workspace` the id goes to the **account**, and there only an installation
    // group fits. Accepting any plane here stored a scoped id in
    // `user.group` — the pollution migration 45 repairs — and also escaped
    // `canAssignGroup`, which queries the current plane.
    const response = await supertest(kernel.server)
      .patch(`/users/${alpha.member.user._id}`)
      .set('Cookie', cookies)
      .send({ group: scoped._id.toString() })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('GROUP_NOT_FOUND')

    const untouched = await orFail(
      stores.users.collection().findOne({
        _id: alpha.member.user._id,
      }),
    )

    expect(String(stores.users.entity(untouched).group._id)).not.toBe(
      scoped._id.toString(),
    )
  })
})

describe('E2E account credentials inside a workspace', () => {
  beforeEach(resetIsolationSuite)

  /**
   * Bob owns beta and is a plain member of alpha; alpha's administrator holds
   * MANAGE_USERS only through the alpha membership.
   */
  async function sharedAccount(): Promise<
    Awaited<ReturnType<typeof makeIsolationPair>>
  > {
    const pair = await makeIsolationPair()
    await joinWorkspace(pair.alpha, pair.beta.member.user._id)
    return pair
  }

  async function passwordHashOf(userId: string): Promise<unknown> {
    const doc = await TenantScope.runInInstallationScope(() =>
      stores.users
        .collection()
        .findOne({ _id: userId }, { includeHidden: true }),
    )
    return doc?.password
  }

  it.each([
    ['password', { password: 'Tomad@123A' }],
    ['email', { email: 'tomada@example.com' }],
    ['status', { status: USER_STATUS.INACTIVE }],
  ])(
    'workspace admin cannot change the %s of an account that is also in another workspace',
    async (_field, body) => {
      const { alpha, beta } = await sharedAccount()
      const bob = beta.member.user
      const hashBefore = await passwordHashOf(bob._id)

      const response = await supertest(kernel.server)
        .patch(`/users/${bob._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send(body)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('ACCOUNT_CREDENTIALS_INSTALLATION_ONLY')

      const after = await orFail(
        stores.users.collection().findOne({ _id: bob._id }),
      )
      expect(after.email).toBe(bob.email)
      expect(after.status).toBe(USER_STATUS.ACTIVE)
      expect(await passwordHashOf(bob._id)).toBe(hashBefore)
    },
  )

  it('workspace admin resets the password of an account that only exists in the workspace', async () => {
    const { alpha } = await makeIsolationPair()
    const accountId = await createWorkspaceOnlyAccount(alpha)

    const response = await supertest(kernel.server)
      .patch(`/users/${accountId}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ password: 'Nov@Senha123', status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(200)
    expect(await passwordHashOf(accountId)).not.toBe('hash')
  })

  it('password and deactivation bump the session generation once, in the same write', async () => {
    const { alpha } = await makeIsolationPair()
    const accountId = await createWorkspaceOnlyAccount(alpha)
    const before = await orFail(
      stores.users.collection().findOne({ _id: accountId }),
    )

    const response = await supertest(kernel.server)
      .patch(`/users/${accountId}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ password: 'Nov@Senha123', status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(200)
    const after = await orFail(
      stores.users.collection().findOne({ _id: accountId }),
    )
    const expected = (before.sessionVersion ?? 0) + 1
    expect(after.sessionVersion).toBe(expected)
    expect(response.body.sessionVersion).toBe(expected)
  })

  it('workspace admin cannot change the password of an account with installation authority', async () => {
    const { alpha } = await makeIsolationPair()
    const menu = await orFail(
      stores.permissions
        .collection()
        .findOne({ slug: AREA_CAPABILITY.MANAGE_MENU }),
    )
    const accountId = await createWorkspaceOnlyAccount(alpha, [
      String(menu._id),
    ])

    const response = await supertest(kernel.server)
      .patch(`/users/${accountId}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ password: 'Tomad@123A' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('ACCOUNT_CREDENTIALS_INSTALLATION_ONLY')
    expect(await passwordHashOf(accountId)).toBe('hash')
  })

  it('workspace admin still edits the name, echoing the current email and status', async () => {
    const { alpha, beta } = await sharedAccount()
    const bob = beta.member.user

    const response = await supertest(kernel.server)
      .patch(`/users/${bob._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({
        name: 'Bob Renomeado',
        email: bob.email,
        status: USER_STATUS.ACTIVE,
      })

    expect(response.statusCode).toBe(200)
    expect(response.body.name).toBe('Bob Renomeado')
  })

  it('workspace admin cannot edit a member with more authority in the workspace', async () => {
    const { alpha } = await sharedAccount()
    const owner = await createIsolatedWorkspace({
      slug: 'gamma',
      permissionSlugs: [],
    })
    // A capability alpha's administrator does not hold.
    const settings =
      (await stores.permissions
        .collection()
        .findOne({ slug: AREA_CAPABILITY.MANAGE_SETTINGS })) ??
      (await stores.permissions.create({
        name: AREA_CAPABILITY.MANAGE_SETTINGS,
        slug: AREA_CAPABILITY.MANAGE_SETTINGS,
        description: AREA_CAPABILITY.MANAGE_SETTINGS,
      }))
    await joinWorkspace(alpha, owner.member.user._id, [
      ...alpha.member.permissions,
      String(settings._id),
    ])

    const response = await supertest(kernel.server)
      .patch(`/users/${owner.member.user._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Rebaixado' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('CANNOT_UPDATE_PRIVILEGED_USER')
  })

  it('installation users manager still changes the password inside a workspace', async () => {
    const { alpha, beta } = await sharedAccount()
    const manager = await createUsersManager()
    await joinWorkspace(alpha, manager.user._id, alpha.member.permissions)
    const bob = beta.member.user
    const hashBefore = await passwordHashOf(bob._id)

    const response = await supertest(kernel.server)
      .patch(`/users/${bob._id}`)
      .set('Cookie', manager.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ password: 'Nov@Senha123' })

    expect(response.statusCode).toBe(200)
    expect(await passwordHashOf(bob._id)).not.toBe(hashBefore)
  })
})

describe('E2E User Update Controller > metadata', () => {
  beforeEach(() => resetSuite(stores.userMetadataGroups))

  it('changes only the group the body mentions and keeps the rest', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedAccountMetadataGroup()
    await stores.users.collection().updateOne(
      { _id: user._id },
      {
        $set: {
          metadata: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
        },
      },
    )

    const response = await supertest(kernel.server)
      .patch(`/users/${user._id}`)
      .set('Cookie', cookies)
      .send({ metadata: { dados: { departamento: 'RH' } } })

    expect(response.statusCode).toBe(200)
    expect(response.body.metadata).toEqual({
      dados: { cpf: '529.982.247-25', departamento: 'RH' },
    })
    const shown = await supertest(kernel.server)
      .get(`/users/${user._id}`)
      .set('Cookie', cookies)
    expect(shown.body.metadata).toEqual({
      dados: { cpf: '529.982.247-25', departamento: 'RH' },
    })
  })

  it('answers 422 with the field path and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .patch(`/users/${user._id}`)
      .set('Cookie', cookies)
      .send({ name: 'Nome Novo', metadata: { dados: { cpf: '000' } } })

    expect(response.statusCode).toBe(422)
    expect(response.body.errors).toHaveProperty(['metadata.dados.cpf'])
    const stored = await stores.users.collection().findOne({ _id: user._id })
    expect(stored?.name).toBe('Test User')
  })

  it('whoever is not allowed does not write the metadata of another account (403)', async () => {
    const { user } = await createAuthenticatedUser()
    const outsider = await createAuthenticatedUserInGroup({
      groupSlug: 'sem-acesso',
      groupName: 'Sem acesso',
      permissionSlugs: [],
    })
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .patch(`/users/${user._id}`)
      .set('Cookie', outsider.cookies)
      .send({ metadata: { dados: { departamento: 'RH' } } })

    expect(response.statusCode).toBe(403)
  })
})
