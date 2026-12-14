import { getRouteApi } from '@tanstack/react-router'

import { Picture } from '#/components/common/picture'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

const rootApi = getRouteApi('__root__')

export function Logo({
  className,
}: {
  readonly className?: string
}): React.JSX.Element {
  const { baseUrl, logoLargeDarkUrl } = rootApi.useLoaderData()
  const lightSrc = `${baseUrl}/storage/logo-large.webp`
  const darkSrc = logoLargeDarkUrl || lightSrc

  return (
    <>
      <Picture
        data-slot="logo"
        data-testid="app-logo"
        src={lightSrc}
        alt={m.layout_logo_logo()}
        width={160}
        height={40}
        position="top"
        className={cn(className, 'dark:hidden')}
      />
      <Picture
        data-slot="logo"
        data-testid="app-logo"
        src={darkSrc}
        alt={m.layout_logo_logo()}
        width={160}
        height={40}
        position="top"
        className={cn(className, 'hidden dark:block')}
      />
    </>
  )
}
