import { DownloadSimpleIcon, StorefrontIcon } from '@phosphor-icons/react'
import * as React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { m } from '#/paraglide/messages.js'

import { ICON_BY_CATEGORY } from './apps'
import type { RepositoryApp } from './apps'
import { InstallDialog } from './install-dialog'

type AppCardProps = {
  app: RepositoryApp
  canInstall: boolean
}

const NOT_INSTALLABLE_TITLE: Record<string, () => string> = {
  REPOSITORY_PACKAGE_CARRIES_CODE: m.repository_package_carries_code,
}

function blockedReason(app: RepositoryApp, canInstall: boolean): string {
  if (!canInstall) return m.repository_requires_import_export()
  return (
    NOT_INSTALLABLE_TITLE[app.notInstallableReason ?? '']?.() ??
    m.repository_app_not_installable()
  )
}

export function AppCard({ app, canInstall }: AppCardProps): React.JSX.Element {
  // A lookup of module-level components, not one returned by a call in render
  // (react.dev/reference/eslint-plugin-react-hooks/lints/static-components).
  const Icon = ICON_BY_CATEGORY[app.category] ?? StorefrontIcon

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-5 text-primary" />
          {app.name}
        </CardTitle>
        <CardDescription>{app.description}</CardDescription>
        <CardAction className="flex gap-2">
          {!app.installable && (
            <Badge variant="outline">{m.common_unavailable()}</Badge>
          )}
          <Badge variant="secondary">{app.category}</Badge>
        </CardAction>
      </CardHeader>

      <CardContent className="flex-1">
        {app.tables.length > 0 && (
          <React.Fragment>
            <p className="text-xs font-medium text-muted-foreground">
              {m.repository_app_card_tables({ count: app.tables.length })}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {app.tables.join(' · ')}
            </p>
          </React.Fragment>
        )}

        {!app.installable && (
          <p className="mt-2 text-xs text-muted-foreground">
            {blockedReason(app, true)}
          </p>
        )}
      </CardContent>

      <CardFooter className="justify-between gap-2 border-t">
        <span className="font-mono text-xs text-muted-foreground">
          v{app.version} • {app.author}
        </span>

        {canInstall && app.installable && (
          <InstallDialog
            app={app}
            render={
              <Button size="sm">
                <DownloadSimpleIcon data-icon="inline-start" />
                {m.repository_app_card_install()}
              </Button>
            }
          />
        )}

        {/* `focusableWhenDisabled`: the button stays disabled (aria-disabled),
            but gets focus and pointer, and the reason shows in the Tooltip; the
            `title` alone did not reach touch nor the screen reader. */}
        {(!canInstall || !app.installable) && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="sm"
                  variant="outline"
                  disabled
                  focusableWhenDisabled
                  className="opacity-60"
                />
              }
            >
              <DownloadSimpleIcon data-icon="inline-start" />
              {m.common_unavailable()}
            </TooltipTrigger>
            <TooltipContent>{blockedReason(app, canInstall)}</TooltipContent>
          </Tooltip>
        )}
      </CardFooter>
    </Card>
  )
}
