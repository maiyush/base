import { notFound } from '@tanstack/react-router'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'

/**
 * The 404 of a detail `loader` becomes the "not found" screen.
 *
 * Without this the 404 climbs to `defaultErrorComponent`, the **error** screen,
 * and an id in the URL that points to nothing is not a system failure.
 *
 * Only for detail routes whose id came from the URL. **A 404 from this API also
 * means "it exists and it is not yours"** (data scope answers 404 instead of
 * 403 so it does not confirm existence), which is why the conversion never
 * clears cache nor assumes the record is gone.
 *
 * Any other error (5xx included) is rethrown untouched: a server failure must
 * never be shown as "not found".
 */
export async function loadOrNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    if (HTTPError.hasStatus(error, HTTPStatus.NOT_FOUND)) {
      throw notFound()
    }

    throw error
  }
}
