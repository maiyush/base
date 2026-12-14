import {
  CalendarIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ListIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { ButtonGroup } from '#/components/ui/button-group'
import { Input } from '#/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { localISOWeek } from '#/lib/local-calendar'
import { m } from '#/paraglide/messages.js'

export type CalendarViewMode = 'week' | 'month' | 'agenda'

type CalendarToolbarProps = {
  readonly currentDate: Date
  readonly viewMode: CalendarViewMode
  readonly onPrevious: () => void
  readonly onNext: () => void
  readonly onToday: () => void
  readonly onChangeView: (mode: CalendarViewMode) => void
  readonly onSelectDate: (date: Date) => void
}

// CSS `capitalize` would uppercase every word ("Outubro De 2026"); only the
// first letter of the formatted string goes uppercase.
function capitalizeFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

const VIEW_ITEMS = [
  {
    mode: 'agenda',
    get label(): string {
      return m.views_calendar_toolbar_agenda()
    },
    icon: ListIcon,
  },
  {
    mode: 'month',
    get label(): string {
      return m.views_calendar_toolbar_month()
    },
    icon: CalendarIcon,
  },
  {
    mode: 'week',
    get label(): string {
      return m.views_calendar_toolbar_week()
    },
    icon: SquaresFourIcon,
  },
] as const satisfies ReadonlyArray<{
  mode: CalendarViewMode
  label: string
  icon: React.ComponentType<{ className?: string }>
}>

function getTitle(currentDate: Date, viewMode: CalendarViewMode): string {
  // The agenda lists every event, from any month: the current month label
  // ("Outubro de 2026") over July events was misleading.
  if (viewMode === 'agenda') return m.views_calendar_toolbar_all_events()
  if (viewMode === 'month') {
    return capitalizeFirst(
      formatInstantIn(
        currentDate,
        m.views_calendar_month_pattern(),
        BROWSER_TIME_ZONE,
      ),
    )
  }

  return capitalizeFirst(
    formatInstantIn(
      currentDate,
      m.views_calendar_week_pattern(),
      BROWSER_TIME_ZONE,
    ),
  )
}

function toMonthInputValue(date: Date): string {
  return formatInstantIn(date, 'yyyy-MM', BROWSER_TIME_ZONE)
}

function parseMonthInputValue(value: string): Date | null {
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return null
  return new Date(year, month - 1, 1)
}

function parseWeekInputValue(value: string): Date | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const week = Number(match[2])
  if (!Number.isFinite(year) || !Number.isFinite(week)) return null
  if (week < 1 || week > 53) return null

  // ISO week 1 is the week containing Jan 4th; anchor at UTC to avoid TZ drift.
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Day = jan4.getUTCDay() || 7 // Sunday => 7
  const mondayWeek1 = new Date(jan4)
  mondayWeek1.setUTCDate(jan4.getUTCDate() - jan4Day + 1)
  mondayWeek1.setUTCDate(mondayWeek1.getUTCDate() + (week - 1) * 7)

  return new Date(
    mondayWeek1.getUTCFullYear(),
    mondayWeek1.getUTCMonth(),
    mondayWeek1.getUTCDate(),
  )
}

export function CalendarToolbar({
  currentDate,
  viewMode,
  onPrevious,
  onNext,
  onToday,
  onChangeView,
  onSelectDate,
}: CalendarToolbarProps): React.JSX.Element {
  const [isPickerOpen, setIsPickerOpen] = React.useState(false)

  const canPickDirectly = viewMode === 'month' || viewMode === 'week'

  return (
    <div
      data-slot="calendar-toolbar"
      data-testid="calendar-toolbar"
      className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-center gap-2">
        {/* Hoje/previous/next navigate by period, and the agenda has no
            period: hide them. */}
        {viewMode !== 'agenda' && (
          <ButtonGroup
            aria-label={m.views_calendar_toolbar_period_navigation()}
          >
            <Button
              data-testid="calendar-today-btn"
              variant="outline"
              size="sm"
              onClick={onToday}
              className="cursor-pointer shadow-none"
            >
              {m.common_today()}
            </Button>
            <Button
              aria-label={m.views_calendar_toolbar_previous_period()}
              data-testid="calendar-prev-btn"
              variant="outline"
              size="icon-sm"
              onClick={onPrevious}
              className="cursor-pointer"
            >
              <CaretLeftIcon />
            </Button>
            <Button
              aria-label={m.views_calendar_toolbar_next_period()}
              data-testid="calendar-next-btn"
              variant="outline"
              size="icon-sm"
              onClick={onNext}
              className="cursor-pointer"
            >
              <CaretRightIcon />
            </Button>
          </ButtonGroup>
        )}
        {canPickDirectly && (
          <Popover
            open={isPickerOpen}
            onOpenChange={setIsPickerOpen}
          >
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-1 h-8 cursor-pointer px-2 text-sm font-medium"
                />
              }
            >
              {getTitle(currentDate, viewMode)}
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-64 gap-3"
            >
              <CalendarPeriodPicker
                currentDate={currentDate}
                viewMode={viewMode}
                onCancel={() => setIsPickerOpen(false)}
                onApply={(date) => {
                  onSelectDate(date)
                  setIsPickerOpen(false)
                }}
              />
            </PopoverContent>
          </Popover>
        )}
        {!canPickDirectly && (
          <div className="ml-1 text-sm font-medium">
            {getTitle(currentDate, viewMode)}
          </div>
        )}
      </div>

      <ToggleGroup
        variant="outline"
        size="sm"
        aria-label={m.views_calendar_toolbar_calendar_view()}
        value={[viewMode]}
        onValueChange={(value): void => {
          // Clicking the active view returns empty: it stays active.
          const [next] = value
          const mode = VIEW_ITEMS.find((item) => item.mode === next)?.mode
          if (mode) onChangeView(mode)
        }}
      >
        {VIEW_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <ToggleGroupItem
              key={item.mode}
              value={item.mode}
              // Below sm the label goes away and the icon remains: the name goes here.
              aria-label={item.label}
              className="cursor-pointer data-pressed:bg-primary data-pressed:text-primary-foreground"
            >
              <Icon data-icon="inline-start" />
              <span className="hidden sm:inline">{item.label}</span>
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

/**
 * The month/week picker content. It mounts with the popover open, so the
 * draft is born from the current period on every opening, with no effect mirroring the
 * screen date.
 */
function CalendarPeriodPicker({
  currentDate,
  viewMode,
  onCancel,
  onApply,
}: {
  readonly currentDate: Date
  readonly viewMode: CalendarViewMode
  readonly onCancel: () => void
  readonly onApply: (date: Date) => void
}): React.JSX.Element {
  const [monthValue, setMonthValue] = React.useState(() =>
    toMonthInputValue(currentDate),
  )
  const [weekValue, setWeekValue] = React.useState(() =>
    localISOWeek(currentDate),
  )

  function apply(): void {
    let parsed: Date | null = parseWeekInputValue(weekValue)
    if (viewMode === 'month') parsed = parseMonthInputValue(monthValue)
    if (parsed) onApply(parsed)
  }

  return (
    <React.Fragment>
      <PopoverHeader>
        <PopoverTitle>
          {viewMode === 'month' && m.views_calendar_toolbar_select_month_year()}
          {viewMode !== 'month' && m.views_calendar_toolbar_select_week()}
        </PopoverTitle>
        <PopoverDescription className="text-xs">
          {viewMode === 'month' &&
            m.views_calendar_toolbar_choose_month_year_directly()}
          {viewMode !== 'month' && m.views_calendar_toolbar_choose_week_year()}
        </PopoverDescription>
      </PopoverHeader>

      {viewMode === 'month' && (
        <Input
          aria-label={m.views_calendar_toolbar_month_year()}
          type="month"
          value={monthValue}
          onChange={(event) => setMonthValue(event.target.value)}
        />
      )}
      {viewMode !== 'month' && (
        <Input
          aria-label={m.views_calendar_toolbar_week()}
          type="week"
          value={weekValue}
          onChange={(event) => setWeekValue(event.target.value)}
        />
      )}

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={onCancel}
        >
          {m.common_cancel()}
        </Button>
        <Button
          type="button"
          size="sm"
          className="cursor-pointer"
          onClick={apply}
        >
          {m.common_apply()}
        </Button>
      </div>
    </React.Fragment>
  )
}
