import { createFileRoute } from '@tanstack/react-router'

/**
 * Liveness of the app itself (`architecture.md` §7): `200` with `no-store`, no
 * auth and no infrastructure detail. It does not query the API -- frontend and
 * backend go up and down on their own, and a probe that depended on the neighbor
 * would restart this healthy app when only the API went down.
 */
export const Route = createFileRoute('/health-check')({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          { status: 'ok' },
          { headers: { 'Cache-Control': 'no-store' } },
        ),
    },
  },
})
