import {
  ArrowRightIcon,
  PuzzlePieceIcon,
  TableIcon,
  WrenchIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { m } from '#/paraglide/messages.js'

type ShortcutCardProps = {
  to: '/tables' | '/extensions' | '/tools'
  icon: typeof TableIcon
  title: string
  description: string
}

function ShortcutCard({
  to,
  icon: Icon,
  title,
  description,
}: ShortcutCardProps): React.JSX.Element {
  return (
    <Link
      to={to}
      className="block"
    >
      <Card className="hover:bg-accent/50 transition-colors h-full flex flex-col">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Icon className="size-5 text-primary" />
            <span>{title}</span>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="mt-auto text-sm text-muted-foreground inline-flex items-center gap-1">
          {m.welcome_go({ value: title.toLowerCase() })}
          <ArrowRightIcon className="size-3" />
        </CardContent>
      </Card>
    </Link>
  )
}

export default function WelcomeModule(): React.JSX.Element {
  const setting = useQuery(settingQueryOptions())
  let systemName = 'LowCodeJS'
  if (setting.status === 'success') systemName = setting.data.SYSTEM_NAME

  return (
    <PageShell data-testid="module-welcome">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>{m.welcome_welcome({ systemName })}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        <div className="flex max-w-3xl flex-col gap-4">
          <p className="text-muted-foreground">
            {m.welcome_welcome_page_provided_extension()}
            <code className="mx-1 px-1 py-0.5 rounded bg-muted text-xs font-mono">
              core/welcome
            </code>
            {m.welcome_attach_module_menu_item_through()}
            <Link
              to="/menus/new"
              className="ml-1 underline underline-offset-4 hover:text-primary"
            >
              {m.welcome_menus_create({ value: '>' })}
            </Link>
            {m.welcome_type()} <strong>{m.welcome_extension_module()}</strong>
            {m.welcome_show_system_home_page()}
          </p>

          <div className="grid gap-3 grid-cols-1 md:grid-cols-3">
            <ShortcutCard
              to="/tables"
              icon={TableIcon}
              title={m.welcome_tables()}
              description={m.welcome_create_manage_dynamic_tables_typed()}
            />
            <ShortcutCard
              to="/tools"
              icon={WrenchIcon}
              title={m.welcome_tools()}
              description={m.welcome_access_administrative_tools_such_clone()}
            />
            <ShortcutCard
              to="/extensions"
              icon={PuzzlePieceIcon}
              title={m.welcome_extensions()}
              description={m.welcome_turn_plugins_modules_tools_off()}
            />
          </div>
        </div>
      </PageShellContent>
    </PageShell>
  )
}
