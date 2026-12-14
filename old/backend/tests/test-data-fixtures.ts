import supertest from 'supertest'

import { kernel } from '#start/kernel'

/** Base of the test data generator routes. */
export const TEST_DATA = '/tools/generate-test-data'

/**
 * Polls the status until the job finishes (or 50 rounds of 100 ms) and returns
 * the last body; throws if the job fails. The generation runs in the background in the
 * same process.
 */
export async function waitGenerationJob(
  cookies: string[],
  jobId: string,
): Promise<{ status: string; [key: string]: unknown }> {
  let body = { status: 'pending' }
  for (
    let attempt = 0;
    attempt < 50 && body.status !== 'completed';
    attempt++
  ) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    const polled = await supertest(kernel.server)
      .get(`${TEST_DATA}/status/${jobId}`)
      .set('Cookie', cookies)
    body = polled.body
    if (body.status === 'failed') throw new Error(polled.body.error)
  }
  return body
}
