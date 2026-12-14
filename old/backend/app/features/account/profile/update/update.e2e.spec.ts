import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedAccountMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E Profile Update Controller', () => {
  beforeEach(() => resetSuite())

  describe('PUT /profile', () => {
    it('must update the user profile successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Nome Atualizado',
          email: user.email,
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Nome Atualizado')
    })

    it('does not change the e-mail without the current password', async () => {
      const { cookies, user } = await createAuthenticatedUser({
        password: 'password123',
      })

      const withoutPassword = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({ name: 'Test User', email: 'novo-dono@example.com' })

      expect(withoutPassword.statusCode).toBe(422)
      expect(withoutPassword.body.code).toBe('VALIDATION_ERROR')

      const wrongPassword = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Test User',
          email: 'novo-dono@example.com',
          currentPassword: 'senha-errada',
        })

      expect(wrongPassword.statusCode).toBe(401)
      expect(wrongPassword.body.code).toBe('INVALID_CREDENTIALS')

      // The e-mail stays the same: without the password, the account does not change owners.
      const stored = await stores.users.collection().findOne({ _id: user._id })
      expect(stored?.email).toBe(user.email)

      // With the current password, the change goes through: the guard cannot have closed the
      // legitimate path.
      const withPassword = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Test User',
          email: 'novo-dono@example.com',
          currentPassword: 'password123',
        })

      // The new address only waits for the confirmation from its own mailbox
      // (`backend.md` §5.7 item 7): the login does not move.
      expect(withPassword.statusCode).toBe(200)
      expect(withPassword.body.email).toBe(user.email)
      const waiting = await stores.users
        .collection()
        .findOne({ _id: user._id }, { includeHidden: true })
      expect(waiting?.email).toBe(user.email)
      expect(waiting?.pendingEmail).toBe('novo-dono@example.com')
    })

    it('refuses newPassword without allowPasswordChange instead of ignoring it', async () => {
      const { cookies, user } = await createAuthenticatedUser({
        password: 'password123',
      })

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Test User',
          email: user.email,
          currentPassword: 'password123',
          newPassword: 'NovaSenha@123',
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('allowPasswordChange')

      // The old password still holds: nothing was stored.
      const signIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: user.email, password: 'password123' })
      expect(signIn.statusCode).toBe(204)
    })

    it('changes the password with allowPasswordChange and the current password', async () => {
      const { cookies, user } = await createAuthenticatedUser({
        password: 'password123',
      })

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Test User',
          email: user.email,
          allowPasswordChange: true,
          currentPassword: 'password123',
          newPassword: 'NovaSenha@123',
        })

      expect(response.statusCode).toBe(200)

      const signIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: user.email, password: 'NovaSenha@123' })
      expect(signIn.statusCode).toBe(204)
    })

    it('refuses to change the own e-mail to that of another account', async () => {
      const master = await createAuthenticatedUser({
        email: 'master@example.com',
        name: 'Master',
      })
      const attacker = await createAuthenticatedUser({
        email: 'atacante@example.com',
        name: 'Atacante',
      })

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', attacker.cookies)
        .send({ name: 'Atacante', email: master.user.email })

      // Without this guard the change was accepted, and the MASTER's recovery code
      // started matching two documents.
      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_ALREADY_EXISTS')

      const stored = await stores.users
        .collection()
        .findOne({ _id: attacker.user._id })
      expect(stored?.email).toBe('atacante@example.com')
    })
  })
})

describe('E2E Profile Update sessions and fields', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('sign-in-ip')
    await resetRateLimit('sign-in-account')
  })

  it('drops the current session after a password change and refuses the old password', async () => {
    const { cookies, user } = await createAuthenticatedUser({
      password: 'password123',
    })

    const changed = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Test User',
        email: user.email,
        allowPasswordChange: true,
        currentPassword: 'password123',
        newPassword: 'NovaSenha@123',
      })
    expect(changed.statusCode).toBe(200)

    const stale = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)
    const old = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: user.email, password: 'password123' })

    expect(stale.statusCode).toBe(401)
    expect(stale.body.code).toBe('AUTHENTICATION_REQUIRED')
    expect(old.statusCode).toBe(401)
    expect(old.body.code).toBe('INVALID_CREDENTIALS')
  })

  it('keeps notificationsEnabled off once turned off', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Test User',
        email: user.email,
        notificationsEnabled: false,
      })
    const shown = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).not.toHaveProperty('password')
    expect(shown.body.notificationsEnabled).toBe(false)
  })

  it('answers 422 for a weak new password and keeps the old one', async () => {
    const { cookies, user } = await createAuthenticatedUser({
      password: 'password123',
    })

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Test User',
        email: user.email,
        allowPasswordChange: true,
        currentPassword: 'password123',
        newPassword: 'fraca',
      })
    const signIn = await supertest(kernel.server)
      .post('/authentication/sign-in')
      .send({ email: user.email, password: 'password123' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(signIn.statusCode).toBe(204)
  })

  it('answers 422 naming name and e-mail for an empty body', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({})

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(Object.keys(response.body.errors)).toEqual(
      expect.arrayContaining(['name', 'email']),
    )
  })

  it('an e-mail change only waits: the session stays and the login is the old address', async () => {
    const { cookies } = await createAuthenticatedUser({
      email: 'velho@example.com',
      password: 'password123',
    })

    const changed = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Test User',
        email: 'novo@example.com',
        currentPassword: 'password123',
      })
    expect(changed.statusCode).toBe(200)
    expect(changed.body.email).toBe('velho@example.com')

    const shown = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(shown.body.email).toBe('velho@example.com')
    expect(shown.body).not.toHaveProperty('pendingEmail')
  })
})

describe('E2E Profile Update Controller > metadata', () => {
  beforeEach(() => resetSuite(stores.userMetadataGroups))

  it('writes only the selfEdit field and ignores the rest of the body', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedAccountMetadataGroup()
    await stores.users.collection().updateOne(
      { _id: user._id },
      {
        $set: { metadata: { dados: { cpf: '529.982.247-25' } } },
      },
    )

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Test User',
        email: user.email,
        metadata: {
          dados: {
            telefone: '(11) 91234-5678',
            departamento: 'CEO',
            cpf: '111.444.777-35',
          },
        },
      })

    expect(response.statusCode).toBe(200)
    expect(response.body.metadata).toEqual({
      dados: { cpf: '529.982.247-25', telefone: '11912345678' },
    })
    const stored = await stores.users.collection().findOne({ _id: user._id })
    expect(stored?.metadata).toEqual({
      dados: { cpf: '529.982.247-25', telefone: '11912345678' },
    })
  })

  it('answers 422 with the field path and writes nothing', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedAccountMetadataGroup()

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({
        name: 'Outro Nome',
        email: user.email,
        metadata: { dados: { telefone: 'nao e telefone' } },
      })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty(['metadata.dados.telefone'])
    const stored = await stores.users.collection().findOne({ _id: user._id })
    expect(stored?.name).toBe('Test User')
  })

  it('GET /profile answers only the metadata that still has a definition', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedAccountMetadataGroup()
    await stores.users.collection().updateOne(
      { _id: user._id },
      {
        $set: {
          metadata: {
            dados: { telefone: '(11) 91234-5678', removido: 'x' },
            antigo: { campo: 'y' },
          },
        },
      },
    )

    const response = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.metadata).toEqual({
      dados: { telefone: '(11) 91234-5678' },
    })
  })
})
