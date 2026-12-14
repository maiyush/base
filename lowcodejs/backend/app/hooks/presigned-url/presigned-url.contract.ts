import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * Swaps the URL of every file that comes out in a response for a signed URL with
 * expiration.
 *
 * It is a global hook, and not each route's work, because files show up
 * everywhere: record attachment, system logo, menu icon, image pasted into a
 * rich text. A forgotten route would return the raw URL of the object, and the symptom
 * would be a broken image months later.
 */
export abstract class PresignedUrlHookContract {
  abstract handle(
    request: FastifyRequest,
    response: FastifyReply,
    payload: unknown,
  ): Promise<unknown>
}
