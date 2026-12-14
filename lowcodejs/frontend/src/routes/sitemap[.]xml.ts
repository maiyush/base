import { createFileRoute } from '@tanstack/react-router'

import { getAppBaseUrl } from '#/lib/get-api-config'
import {
  SEO_FILE_CACHE_CONTROL,
  SITEMAP_ENTRIES,
  buildSitemapXml,
} from '#/lib/sitemap'

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const sitemap = buildSitemapXml(await getAppBaseUrl(), SITEMAP_ENTRIES)

        return new Response(sitemap, {
          headers: {
            'Content-Type': 'application/xml',
            'Cache-Control': SEO_FILE_CACHE_CONTROL,
          },
        })
      },
    },
  },
})
