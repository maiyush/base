import {
  CaretLeftIcon,
  CaretRightIcon,
  ChartBarHorizontalIcon,
  FunnelIcon,
  XIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { refInitials } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  WorkspaceFieldDropdownResponse,
} from '@lowcodejs/shared'

import { ZOOM_LEVELS } from './gantt-types'
import type { ZoomLevel } from './gantt-types'

const ZOOM_LABEL: Record<ZoomLevel, () => string> = {
  day: m.views_calendar_week_view_day,
  week: m.views_calendar_toolbar_week,
  month: m.views_calendar_toolbar_month,
}

/** One-click filter: turns the `id` on, and clicking the active one turns it off. */
function FilterPill({
  id,
  active,
  onChange,
  children,
}: {
  readonly id: string
  readonly active: string | null
  readonly onChange: (id: string | null) => void
  readonly children: React.ReactNode
}): React.JSX.Element {
  const isActive = active === id
  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={isActive}
      className="h-auto gap-1 rounded-full border border-transparent px-2 py-0.5 text-caption font-normal transition-colors hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:font-medium"
      onClick={() => {
        let next: string | null = id
        if (isActive) next = null
        onChange(next)
      }}
    >
      {children}
    </Button>
  )
}

type GanttToolbarProps = {
  readonly zoom: ZoomLevel
  readonly onZoomChange: (level: ZoomLevel) => void
  readonly onPrev: () => void
  readonly onNext: () => void
  readonly onToday: () => void
  readonly filterStatus: string | null
  readonly onFilterStatusChange: (id: string | null) => void
  readonly filterMember: string | null
  readonly onFilterMemberChange: (id: string | null) => void
  readonly listOptions: ReadonlyArray<WorkspaceFieldDropdownResponse>
  readonly allMembers: ReadonlyArray<AdministratorUserShowResponse>
}

export function GanttToolbar({
  zoom,
  onZoomChange,
  onPrev,
  onNext,
  onToday,
  filterStatus,
  onFilterStatusChange,
  filterMember,
  onFilterMemberChange,
  listOptions,
  allMembers,
}: GanttToolbarProps): React.JSX.Element {
  const hasActiveFilter = filterStatus !== null || filterMember !== null

  let activeFilterCount = 0
  if (filterStatus) {
    activeFilterCount += 1
  }
  if (filterMember) {
    activeFilterCount += 1
  }

  let filterButtonVariant: 'secondary' | 'ghost' = 'ghost'
  if (hasActiveFilter) {
    filterButtonVariant = 'secondary'
  }

  return (
    <Collapsible className="contents">
      <div
        data-slot="gantt-toolbar"
        data-testid="gantt-toolbar"
        className="flex flex-wrap items-center gap-2 border-b px-3 py-2"
      >
        <ChartBarHorizontalIcon className="size-4 text-muted-foreground" />
        <span className="text-sm font-medium">
          {m.views_gantt_toolbar_gantt()}
        </span>

        <div className="ml-2 flex items-center gap-1">
          <Button
            aria-label={m.views_gantt_toolbar_previous_period()}
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onPrev}
          >
            <CaretLeftIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs"
            onClick={onToday}
          >
            {m.common_today()}
          </Button>
          <Button
            aria-label={m.views_gantt_toolbar_next_period()}
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onNext}
          >
            <CaretRightIcon />
          </Button>
        </div>

        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant={filterButtonVariant}
              size="sm"
              className="ml-2 text-xs"
            />
          }
        >
          <FunnelIcon data-icon="inline-start" />
          {/* "Filtros" alone repeated the table filters button, which sits just
              above (audit 2026-10-26); this is the Gantt shortcut. */}
          {m.views_gantt_toolbar_status_and_members()}
          {hasActiveFilter && (
            <Badge
              variant="default"
              className="ml-1 h-4 px-1 text-meta"
            >
              {activeFilterCount}
            </Badge>
          )}
        </CollapsibleTrigger>

        {hasActiveFilter && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => {
              onFilterStatusChange(null)
              onFilterMemberChange(null)
            }}
          >
            <XIcon data-icon="inline-start" />
            {m.common_clear()}
          </Button>
        )}

        <ToggleGroup
          variant="outline"
          size="sm"
          aria-label={m.views_gantt_toolbar_gantt_scale()}
          className="ml-auto"
          value={[zoom]}
          onValueChange={(value): void => {
            // Clicking the active scale returns empty: it stays active.
            const [next] = value
            const level = ZOOM_LEVELS.find((item) => item === next)
            if (level) onZoomChange(level)
          }}
        >
          {ZOOM_LEVELS.map((level) => (
            <ToggleGroupItem
              key={level}
              value={level}
              className="h-6 px-2 text-xs"
            >
              {ZOOM_LABEL[level]()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <CollapsibleContent className="flex flex-wrap items-center gap-3 border-b bg-muted/20 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">
            {m.views_gantt_toolbar_status()}
          </span>
          <div className="flex flex-wrap gap-1">
            {listOptions.map((opt) => (
              <FilterPill
                key={opt.id}
                id={opt.id}
                active={filterStatus}
                onChange={onFilterStatusChange}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: opt.color ?? 'var(--muted-foreground)',
                  }}
                />
                {opt.label}
              </FilterPill>
            ))}
          </div>
        </div>

        {allMembers.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">
              {m.views_gantt_toolbar_member()}
            </span>
            <div className="flex flex-wrap gap-1">
              {allMembers.map((member) => (
                <FilterPill
                  key={member._id}
                  id={member._id}
                  active={filterMember}
                  onChange={onFilterMemberChange}
                >
                  <Avatar className="size-4">
                    <AvatarFallback className="text-glyph">
                      {refInitials(member)}
                    </AvatarFallback>
                  </Avatar>
                  {member.name || member.email}
                </FilterPill>
              ))}
            </div>
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}
