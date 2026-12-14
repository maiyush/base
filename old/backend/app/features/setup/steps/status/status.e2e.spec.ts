import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { stores } from '#tests/stores-fixtures'

/**
 * `GET /setup/status` stays anonymous — the frontend needs it to decide
 * between the wizard and the login screen. What it stopped doing is announcing the
 * current step and the existence of the MASTER, which together told whoever was
 * looking from outside that the bootstrap window is open and how far it has got.
 */
describe('E2E Setup Status Controller', () => {
  beforeEach(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
  })

  it('without the secret, answers only whether the setup finished', async () => {
    const response = await supertest(kernel.server).get('/setup/status')

    expect(response.statusCode).toBe(200)
    expect(response.body).toHaveProperty('completed')
    expect(response.body.currentStep).toBeNull()
    expect(response.body.hasAdmin).toBe(false)
  })

  it('with the secret, returns the current step', async () => {
    const response = await supertest(kernel.server)
      .get('/setup/status')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)

    expect(response.statusCode).toBe(200)
    // A test installation without an instance Setting: the current step is the
    // first. What matters is that it **shows up** for whoever has the secret.
    expect(response.body.currentStep).toBe('admin')
  })

  it('an old Setting without the step key answers the first one, by the definition default', async () => {
    // A document stored before the step existed (or by a script that only
    // stores what it needs): without `SETUP_CURRENT_STEP` nor `SETUP_COMPLETED`.
    // Mongoose applied the default when hydrating; read raw, `currentStep`
    // vanished from the response.
    await stores.settings
      .collection()
      .raw()
      .insertOne({ workspace: null, SYSTEM_NAME: 'Antiga' })

    const response = await supertest(kernel.server)
      .get('/setup/status')
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)

    expect(response.statusCode).toBe(200)
    expect(response.body.completed).toBe(false)
    expect(response.body.currentStep).toBe('admin')
  })
})

describe('E2E Setup Status secret and workspace header', () => {
  beforeEach(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
  })

  it('answers the anonymous view to a wrong secret, with the steps in order', async () => {
    const response = await supertest(kernel.server)
      .get('/setup/status')
      .set('X-Setup-Secret', 'errado')

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      currentStep: null,
      hasAdmin: false,
      availableDataDrivers: [],
      dataDriver: null,
    })
    expect(response.body.steps).toEqual([
      'admin',
      'name',
      'database',
      'storage',
      'logos',
      'upload',
      'paging',
      'email',
    ])
  })

  it('accepts the secret with spaces at the ends and offers Mongo', async () => {
    const response = await supertest(kernel.server)
      .get('/setup/status')
      .set('X-Setup-Secret', `  ${Env.SETUP_BOOTSTRAP_SECRET}  `)

    expect(response.statusCode).toBe(200)
    expect(response.body.currentStep).toBe('admin')
    expect(response.body.availableDataDrivers).toContain('mongo')
  })

  it('answers 404 WORKSPACE_NOT_FOUND for an x-workspace that does not exist', async () => {
    const response = await supertest(kernel.server)
      .get('/setup/status')
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
