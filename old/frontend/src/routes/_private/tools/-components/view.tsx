import { ArrowRightIcon, FileCodeIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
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
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { EXTENSION_TYPE } from '#/lib/entity'
import { resolvePhosphorIcon } from '#/lib/phosphor-icon'
import { m } from '#/paraglide/messages.js'

// The whole item is the link (`Item render={<Link />}`): it really navigates, and
// hover/focus move the border and the arrow.
const TOOL_ITEM_CLASS = 'group/tool h-full items-start hover:border-primary/40'

function ToolItemArrow(): React.JSX.Element {
  return (
    <ItemActions>
      <ArrowRightIcon
        aria-hidden
        className="size-4 text-muted-foreground transition-transform motion-reduce:transition-none group-hover/tool:translate-x-0.5 group-hover/tool:text-primary group-focus-visible/tool:text-primary"
      />
    </ItemActions>
  )
}

export function ToolsView(): React.JSX.Element {
  const { data } = useSuspenseQuery(activeExtensionsQueryOptions())

  const tools = data.filter((e) => e.type === EXTENSION_TYPE.TOOL)

  return (
    <PageShell data-testid="tools-page">
      <PageShellHeader>
        <PageHeader>
          <div className="flex flex-col gap-0.5">
            <PageHeaderTitle>{m.tools_view_tools()}</PageHeaderTitle>
            <p className="text-sm text-muted-foreground">
              {m.tools_view_utilities_create_import_maintain_tables()}
            </p>
          </div>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
          <Item
            variant="outline"
            className={TOOL_ITEM_CLASS}
            title="core/schema-import"
            data-testid="tool-card-schema-import"
            render={<Link to="/tables/schema-import" />}
          >
            <ItemMedia variant="icon">
              <FileCodeIcon className="size-5 text-primary" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{m.tools_view_import_schema()}</ItemTitle>
              <ItemDescription className="line-clamp-none">
                {m.tools_view_create_several_tables_once_through()}
              </ItemDescription>
            </ItemContent>
            <ToolItemArrow />
          </Item>

          {tools.map((tool) => {
            const Icon = resolvePhosphorIcon(tool.icon)
            return (
              <Item
                key={tool._id}
                variant="outline"
                className={TOOL_ITEM_CLASS}
                // The technical id left the item body; it stays in the title.
                title={`${tool.pkg}/${tool.extensionId}`}
                data-testid={`tool-card-${tool.extensionId}`}
                render={
                  <Link
                    to="/tools/$package/$id"
                    params={{ package: tool.pkg, id: tool.extensionId }}
                  />
                }
              >
                <ItemMedia variant="icon">
                  <Icon className="size-5 text-primary" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{tool.name}</ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {tool.description ?? m.common_no_description()}
                  </ItemDescription>
                </ItemContent>
                <ToolItemArrow />
              </Item>
            )
          })}
        </div>
      </PageShellContent>
    </PageShell>
  )
}
