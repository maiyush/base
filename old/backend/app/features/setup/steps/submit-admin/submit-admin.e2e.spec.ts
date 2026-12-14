import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import UserMongoRepository from '#repositories/user/user.mongo.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The bootstrap window.
 *
 * `POST /setup/step/admin` was anonymous until the setup finished: the first
 * visitor created the MASTER, and as MASTER pointed the SMTP at themselves — the only
 * damage of the wizard that **survives** its completion.
 */
describe('E2E Setup Admin Bootstrap Guard', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
  })

  it('answers 403 without the bootstrap secret', async () => {
    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .send({
        name: 'Dono',
        email: 'dono@example.com',
        password: 'S3nha@123A',
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('SETUP_SECRET_REQUIRED')
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'dono@example.com' }),
    ).toBe(0)
  })

  it('answers 403 with a wrong secret', async () => {
    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .set('X-Setup-Secret', 'nao-e-o-segredo')
      .send({
        name: 'Dono',
        email: 'dono@example.com',
        password: 'S3nha@123A',
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('SETUP_SECRET_REQUIRED')
  })

  it('with the right secret the request gets past the guard', async () => {
    // An invalid body on purpose: the 422 proves the guard let it through without
    // the test creating a MASTER and a Setting the other specs would inherit.
    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({ name: '', email: 'nao-e-email', password: '123' })

    expect(response.statusCode).not.toBe(403)
    expect(response.statusCode).toBe(422)
  })

  it('answers 404 after the setup is completed, even with the secret', async () => {
    await stores.settings
      .collection()
      .updateOne(
        { workspace: null },
        { $set: { SETUP_COMPLETED: true } },
        { upsert: true },
      )

    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({
        name: 'Dono',
        email: 'dono@example.com',
        password: 'S3nha@123A',
      })

    // A completed installation must not even say the route exists. Before this
    // phase it kept accepting: the storage and e-mail steps rewrite the
    // S3 credential and the SMTP host.
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROUTE_NOT_FOUND')
    expect(
      await stores.users
        .collection()
        .countDocuments({ email: 'dono@example.com' }),
    ).toBe(0)

    await stores.settings.collection().deleteOne({ workspace: null })
  })

  it('an old Setting without the stored step accepts the admin step by the definition default', async () => {
    // An instance document prior to the existence of `SETUP_*` (stored raw,
    // without defaults): read raw, `SETUP_CURRENT_STEP` came `undefined` and the
    // `admin` step itself answered 412 SETUP_WRONG_STEP with
    // `expected: 'admin'`. Mongoose applied the default when hydrating.
    await stores.settings.collection().deleteMany({ workspace: null })
    await stores.settings
      .collection()
      .raw()
      .insertOne({ workspace: null, SYSTEM_NAME: 'Antiga' })
    await stores.users.collection().deleteMany({})

    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({
        name: 'Dono',
        email: 'dono-antigo@example.com',
        password: 'S3nha@123A',
        confirmPassword: 'S3nha@123A',
      })

    expect(response.statusCode).toBe(201)
    expect(response.body.completed).toBe(false)
    expect(response.body.currentStep).toBe('name')

    await stores.users.collection().deleteMany({})
    await stores.settings.collection().deleteMany({ workspace: null })
  })
  /**
   * The step and existing-MASTER checks were reads before
   * `users.create`: two simultaneous submissions passed both and
   * ended with two MASTERs. The step is now claimed in a conditional
   * update before the account is born.
   */
  it('two simultaneous submissions create a single MASTER', async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
    await stores.users.collection().deleteMany({})

    const submit = (email: string): supertest.Test =>
      supertest(kernel.server)
        .post('/setup/step/admin')
        .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
        .send({
          name: 'Dono',
          email,
          password: 'S3nha@123A',
          confirmPassword: 'S3nha@123A',
        })

    const responses = await Promise.all([
      submit('dono-a@example.com'),
      submit('dono-b@example.com'),
      submit('dono-c@example.com'),
    ])

    // The loser either reads the already advanced step (412 SETUP_WRONG_STEP) or loses the
    // claim (409 SETUP_ADMIN_IN_PROGRESS) -- it depends on timing. What
    // cannot happen is a second 201.
    const created = responses.filter((response) => response.statusCode === 201)
    expect(created).toHaveLength(1)
    for (const response of responses) {
      expect([201, 409, 412]).toContain(response.statusCode)
    }
    expect(
      await stores.users.collection().countDocuments({
        email: {
          $in: [
            'dono-a@example.com',
            'dono-b@example.com',
            'dono-c@example.com',
          ],
        },
      }),
    ).toBe(1)

    await stores.users.collection().deleteMany({})
    await stores.settings.collection().deleteMany({ workspace: null })
  })

  it('gives the admin step back when the MASTER account insert fails', async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
    await stores.users.collection().deleteMany({})

    // On the repository the use-case holds: a `stores.users` spy is another
    // instance, and the insert never saw it.
    const failing = vi
      .spyOn(getInstanceByToken<UserRepository>(UserMongoRepository), 'create')
      .mockRejectedValueOnce(new Error('insert failed on purpose'))
    const response = await supertest(kernel.server)
      .post('/setup/step/admin')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({
        name: 'Dono',
        email: 'dono-falha@example.com',
        password: 'S3nha@123A',
        confirmPassword: 'S3nha@123A',
      })
    failing.mockRestore()

    expect(response.statusCode).toBe(500)
    expect(response.body.code).toBe('SETUP_STEP_SUBMIT_ADMIN_ERROR')
    const setting = await stores.settings
      .collection()
      .findOne({ workspace: null })
    // The rollback takes the claim with it, and the Setting the claim created
    // too: no document reads as the `admin` step, the definition default.
    expect(setting?.SETUP_CURRENT_STEP ?? 'admin').toBe('admin')
    expect(await stores.users.collection().countDocuments({})).toBe(0)

    await stores.settings.collection().deleteMany({ workspace: null })
  })
})
