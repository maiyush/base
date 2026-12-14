import type { Document } from 'mongodb'
import supertest from 'supertest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { stores } from '#tests/stores-fixtures'

/**
 * The instance Setting stopped at a Setup Wizard step. `extra` writes the
 * fields the previous step would already have written.
 */
export async function seedSetupStep(
  step: string,
  extra: Document = {},
): Promise<void> {
  await stores.settings.collection().deleteMany({ workspace: null })
  await stores.settings.collection().insertOne({
    workspace: null,
    SETUP_COMPLETED: false,
    SETUP_CURRENT_STEP: step,
    ...extra,
  })
}

/** The PUT of a step, with the session and the bootstrap `X-Setup-Secret`. */
export function putSetupStep(
  step: string,
  cookies: string[],
  body: Document,
): supertest.Test {
  return supertest(kernel.server)
    .put(`/setup/step/${step}`)
    .set('Cookie', cookies)
    .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
    .send(body)
}

/** The installation Setting as the database stores it, secrets included. */
export async function instanceSetting(): Promise<Document> {
  const doc = await stores.settings
    .collection()
    .findOne({ workspace: null }, { includeHidden: true })
  return doc ?? {}
}
