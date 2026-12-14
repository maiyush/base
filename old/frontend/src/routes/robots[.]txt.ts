import { createFileRoute } from '@tanstack/react-router'

import { getAppBaseUrl } from '#/lib/get-api-config'
import { SEO_FILE_CACHE_CONTROL, buildRobotsTxt } from '#/lib/sitemap'

/**
 * `_private` is a **pathless** layout: it does not enter the URL. Its children
 * come out as `/tables/`, `/users/`, `/settings/` and so on, so a
 * `Disallow: /_private/` matches no path at all and leaves the whole area
 * open to the crawler. The list below is the prefixes the route generator
 * really produces — when creating a new directory in `routes/_private/`,
 * add it here.
 */
const PRIVATE_PREFIXES = [
  '/dashboard/',
  '/e/',
  '/error-logs/',
  '/extensions/',
  '/groups/',
  '/logs/',
  '/menus/',
  '/notifications/',
  '/pages/',
  '/profile/',
  '/settings/',
  '/setup',
  '/tables/',
  '/tools/',
  '/users/',
  '/w/',
  '/workspaces/',
] as const

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: async () => {
        const robotsTxt = buildRobotsTxt({
          appUrl: await getAppBaseUrl(),
          production: import.meta.env.PROD,
          privatePrefixes: PRIVATE_PREFIXES,
        })

        return new Response(robotsTxt, {
          headers: {
            'Content-Type': 'text/plain',
            'Cache-Control': SEO_FILE_CACHE_CONTROL,
          },
        })
      },
    },
  },
})
