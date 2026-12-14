import type supertest from 'supertest'
import { expect } from 'vitest'

/** Driver name, stack or code path: none of that goes out in a response. */
const LEAK =
  /MongoServerError|BSONError|CastError|MongoError|\bPG[A-Z_]{3,}|node_modules|\.ts:\d+|"stack"/

/**
 * The API error envelope: `{ message, status, code, errors? }`, with the
 * body status equal to the HTTP one and no driver or stack leak. A success
 * response passes straight through.
 */
export function expectErrorEnvelope(
  response: supertest.Response,
  where: string,
): void {
  if (response.statusCode < 400) return
  const extra = Object.keys(response.body).filter(
    (key) => !['message', 'status', 'code', 'errors'].includes(key),
  )
  expect(extra, where).toEqual([])
  expect(response.body.status, where).toBe(response.statusCode)
  expect(typeof response.body.code, where).toBe('string')
  expect(typeof response.body.message, where).toBe('string')
  expect(response.text, where).not.toMatch(LEAK)
}
