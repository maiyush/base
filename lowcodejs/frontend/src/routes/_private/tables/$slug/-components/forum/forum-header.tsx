import { SidebarSimpleIcon } from '@phosphor-icons/react'
import React from 'react'

import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { m } from '#/paraglide/messages.js'

import type { ForumComposerLayout } from './forum-types'

type ForumHeaderProps = {
  readonly title: string
  readonly description: string
  readonly composerLayout: ForumComposerLayout
  readonly onChangeLayout: (layout: ForumComposerLayout) => void
}

export function ForumHeader({
  title,
  description,
  composerLayout,
  onChangeLayout,
}: ForumHeaderProps): React.JSX.Element {
  return (
    <div
      data-slot="forum-header"
      data-testid="forum-header"
      className="shrink-0 border-b p-3"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            id="forum-composer-layout-label"
            className="text-xs text-muted-foreground"
          >
            {m.views_forum_header_text_area()}
          </span>
          <ToggleGroup
            variant="outline"
            size="sm"
            aria-labelledby="forum-composer-layout-label"
            value={[composerLayout]}
            onValueChange={(value): void => {
              // Clicking the active layout returns empty: it stays active.
              const [next] = value
              if (next === 'bottom' || next === 'side') onChangeLayout(next)
            }}
          >
            <ToggleGroupItem
              value="bottom"
              aria-label={m.views_forum_header_composer_below()}
              title={m.views_forum_header_composer_below()}
              className="cursor-pointer"
            >
              <SidebarSimpleIcon className="rotate-90" />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="side"
              aria-label={m.views_forum_header_composer_side()}
              title={m.views_forum_header_composer_side()}
              className="cursor-pointer"
            >
              <SidebarSimpleIcon />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
    </div>
  )
}
