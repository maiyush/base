import { CalendarIcon, XIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { NextMonthButton, PreviousMonthButton } from 'react-day-picker'
import type { Locale as DayPickerLocale } from 'react-day-picker/locale'
import { enUS, es, ptBR } from 'react-day-picker/locale'
import { useMaskInput } from 'use-mask-input'

import { Calendar } from '#/components/ui/calendar'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { Locale } from '#/paraglide/runtime.js'
import type { Merge } from '@lowcodejs/shared'

import type { DateRange } from './datepicker-utils'
import {
  MONTHS_SHORT,
  WEEKDAYS,
  formatDate,
  formatDateRange,
  isDateStringValid,
  parseDate,
  parseDateRange,
  toDateMask,
  toDateRangeMask,
} from './datepicker-utils'

/** The calendar locale for each screen language. */
const DAY_PICKER_LOCALE = {
  'pt-BR': ptBR,
  es,
  en: enUS,
} satisfies Record<Locale, DayPickerLocale>

// Fixed Calendar props: labels in the current language, and the arrows
// test-ids. The components stay at module level so they do not remount on every render.
const CALENDAR_PROPS = {
  get locale(): DayPickerLocale {
    return DAY_PICKER_LOCALE[getLocale()]
  },
  labels: {
    labelPrevious: () => m.kit_datepicker_previous_month(),
    labelNext: () => m.kit_datepicker_next_month(),
  },
  formatters: {
    formatWeekdayName: (date: Date) => WEEKDAYS[date.getDay()]?.() ?? '',
    formatMonthDropdown: (date: Date) =>
      MONTHS_SHORT[date.getMonth()]?.() ?? '',
  },
  components: {
    PreviousMonthButton: (props: ComponentProps<'button'>) => (
      <PreviousMonthButton
        {...props}
        data-testid="datepicker-prev-btn"
      />
    ),
    NextMonthButton: (props: ComponentProps<'button'>) => (
      <NextMonthButton
        {...props}
        data-testid="datepicker-next-btn"
      />
    ),
  },
} as const

// ponytail: without minDate/maxDate the year dropdown goes from 1900 to 2100; the
// DayPicker default stopped at the current year and blocked future dates.
const DEFAULT_START_MONTH = new Date(1900, 0, 1)
const DEFAULT_END_MONTH = new Date(2100, 11, 31)

// The separator only shows when what comes after it is typed, as in the
// hand-made mask this one replaces (installed type `jitMasking`).
const DATE_MASK_OPTIONS = {
  jitMasking: true,
  showMaskOnHover: false,
  showMaskOnFocus: false,
} as const

export type DatepickerValue = DateRange

export type DatepickerProps = {
  readonly value: DatepickerValue | null
  readonly onChange: (value: DatepickerValue | null) => void
  readonly displayFormat?: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly readOnly?: boolean
  readonly required?: boolean
  readonly minDate?: Date | null
  readonly maxDate?: Date | null
  readonly className?: string
  /** Two calendars side by side (default) or a single one. */
  readonly useRange?: boolean
  /** Single date (start = end) instead of a range. Default: range. */
  readonly asSingle?: boolean
  /** Separator of the two dates in the input. Default: `~`. */
  readonly separator?: string
  /** Goes to the input: it is the target of the field label `htmlFor`. */
  readonly id?: string
  /** Overrides the root `data-testid`; without it the caller one was lost. */
  readonly 'data-testid'?: string
}

export type SingleDatepickerProps = Omit<
  DatepickerProps,
  'asSingle' | 'useRange' | 'separator'
>

export type RangeDatepickerProps = Merge<
  Omit<DatepickerProps, 'asSingle' | 'useRange'>,
  {
    readonly dualCalendar?: boolean
  }
>

export function SingleDatepicker(
  props: SingleDatepickerProps,
): React.JSX.Element {
  return (
    <Datepicker
      {...props}
      asSingle
      useRange={false}
    />
  )
}

export function RangeDatepicker({
  dualCalendar = true,
  ...props
}: RangeDatepickerProps): React.JSX.Element {
  return (
    <Datepicker
      {...props}
      asSingle={false}
      useRange={dualCalendar}
    />
  )
}

export function Datepicker({
  value,
  onChange,
  displayFormat = 'dd/MM/yyyy',
  placeholder,
  disabled = false,
  readOnly = false,
  required = false,
  minDate,
  maxDate,
  className,
  useRange = true,
  asSingle = false,
  separator = '~',
  id,
  'data-testid': testId = 'datepicker',
}: DatepickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [hoverDate, setHoverDate] = useState<Date | null>(null)

  // Range being picked on the calendar, before the second click confirms it.
  const [rangeStart, setRangeStart] = useState<Date | null>(
    value?.startDate || null,
  )
  const [rangeEnd, setRangeEnd] = useState<Date | null>(value?.endDate || null)

  // The month of the left calendar (in the pair, the right one is the next).
  const [leftCalendarMonth, setLeftCalendarMonth] = useState<Date>(
    value?.startDate || new Date(),
  )

  const getInputValue = (): string => {
    if (!value?.startDate && !value?.endDate) return ''

    if (asSingle) {
      return formatDate(value.startDate, displayFormat)
    }

    return formatDateRange(
      value.startDate,
      value.endDate,
      displayFormat,
      separator,
    )
  }

  const [inputValue, setInputValue] = useState<string>(getInputValue())

  // The mask comes from the display format; the value is never the masked text,
  // it is the date `parseDate`/`parseDateRange` reads from it
  // (_doc-lib/use-mask-input.md#tutorial-basics/static-mask).
  let mask = toDateRangeMask(displayFormat, separator)
  if (asSingle) mask = toDateMask(displayFormat)
  const maskRef = useMaskInput({ mask, options: DATE_MASK_OPTIONS })

  // The outside `value` rules: the text and the range being picked go back to it.
  // During render, with no effect: "adjust state when a prop changes"
  // (react.dev/learn/you-might-not-need-an-effect).
  const valueText = getInputValue()
  const [syncedWith, setSyncedWith] = useState({ value, valueText })
  if (syncedWith.value !== value || syncedWith.valueText !== valueText) {
    setSyncedWith({ value, valueText })
    setInputValue(valueText)
    setRangeStart(value?.startDate || null)
    setRangeEnd(value?.endDate || null)
    if (value?.startDate) {
      setLeftCalendarMonth(value.startDate)
    }
  }

  // Closing the popover discards the unconfirmed range selection
  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (nextOpen) return
    setHoverDate(null)
    setRangeStart(value?.startDate || null)
    setRangeEnd(value?.endDate || null)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const masked = e.target.value
    setInputValue(masked)

    if (asSingle) {
      if (masked === '') {
        onChange(null)
        return
      }

      if (masked.length === displayFormat.length) {
        const parsed = parseDate(masked, displayFormat)
        if (parsed && isDateStringValid(masked, displayFormat)) {
          onChange({ startDate: parsed, endDate: parsed })
        }
      }
    } else {
      if (masked === '') {
        onChange(null)
        return
      }

      const expectedLength = displayFormat.length * 2 + ` ${separator} `.length
      if (masked.length >= expectedLength) {
        const { startDate, endDate } = parseDateRange(
          masked,
          displayFormat,
          separator,
        )
        if (startDate && endDate) {
          onChange({ startDate, endDate })
        }
      }
    }
  }

  const handleClear = (): void => {
    onChange(null)
    setInputValue('')
    setRangeStart(null)
    setRangeEnd(null)
  }

  const handleInputBlur = (): void => {
    if (inputValue === '') {
      onChange(null)
      return
    }

    // Incomplete or invalid text goes back to the current value.
    setInputValue(getInputValue())
  }

  const handleSelectDate = (date: Date): void => {
    if (asSingle) {
      onChange({ startDate: date, endDate: date })
      setInputValue(formatDate(date, displayFormat))
      handleOpenChange(false)
    } else {
      // The first click (or an already closed range) restarts the pick.
      if (!rangeStart || rangeEnd) {
        setRangeStart(date)
        setRangeEnd(null)
      } else {
        let start = rangeStart
        let end = date

        // Second click before the first: the range inverts.
        if (end < start) {
          ;[start, end] = [end, start]
        }

        setRangeStart(start)
        setRangeEnd(end)
        onChange({ startDate: start, endDate: end })
        setInputValue(formatDateRange(start, end, displayFormat, separator))
        handleOpenChange(false)
      }
    }
  }

  const isSelectingRange = !asSingle && rangeStart && !rangeEnd

  const getPlaceholder = (): string => {
    if (placeholder) return placeholder
    if (asSingle) return m.kit_datepicker_select_date()
    return m.kit_datepicker_range_placeholder({ separator })
  }

  // Range painted on the calendar: the confirmed one, or the start up to the day under the
  // mouse while the second click does not come (with a swap if the mouse is before).
  let rangeSelected = {
    from: rangeStart ?? undefined,
    to: rangeEnd ?? undefined,
  }
  if (isSelectingRange && hoverDate) {
    rangeSelected = { from: rangeStart, to: hoverDate }
    if (hoverDate < rangeStart) {
      rangeSelected = { from: hoverDate, to: rangeStart }
    }
  }

  const calendarProps = {
    ...CALENDAR_PROPS,
    'data-testid': 'datepicker-calendar',
    captionLayout: 'dropdown' as const,
    numberOfMonths: (useRange && 2) || 1,
    month: leftCalendarMonth,
    onMonthChange: setLeftCalendarMonth,
    startMonth: minDate ?? DEFAULT_START_MONTH,
    endMonth: maxDate ?? DEFAULT_END_MONTH,
    disabled: [
      minDate && { before: minDate },
      maxDate && { after: maxDate },
    ].filter((matcher) => !!matcher),
    onDayMouseEnter: (date: Date): void => setHoverDate(date),
    onDayMouseLeave: (): void => setHoverDate(null),
  }

  const hasValue = value?.startDate || value?.endDate

  return (
    <InputGroup
      data-slot="datepicker"
      data-testid={testId}
      data-disabled={disabled}
      className={className}
    >
      <InputGroupInput
        data-testid="datepicker-input"
        ref={maskRef}
        id={id}
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        placeholder={getPlaceholder()}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
      />
      <InputGroupAddon align="inline-end">
        {hasValue && !disabled && !readOnly && (
          <InputGroupButton
            size="icon-xs"
            onClick={handleClear}
            aria-label={m.kit_datepicker_clear_date()}
          >
            <XIcon />
          </InputGroupButton>
        )}
        <Popover
          open={open}
          onOpenChange={handleOpenChange}
        >
          <PopoverTrigger
            render={
              <InputGroupButton
                data-testid="datepicker-calendar-btn"
                size="icon-xs"
                disabled={disabled || readOnly}
                aria-label={m.kit_datepicker_open_calendar()}
              />
            }
          >
            <CalendarIcon />
          </PopoverTrigger>
          <PopoverContent
            className="w-auto p-0"
            align="end"
            sideOffset={8}
          >
            {/* `onSelect` uses only the clicked day: the two-click rule with
                swap and the closing stay in `handleSelectDate`. */}
            {asSingle && (
              <Calendar
                {...calendarProps}
                mode="single"
                selected={value?.startDate ?? undefined}
                onSelect={(_, day) => handleSelectDate(day)}
              />
            )}
            {!asSingle && (
              <Calendar
                {...calendarProps}
                mode="range"
                selected={rangeSelected}
                onSelect={(_, day) => handleSelectDate(day)}
              />
            )}
          </PopoverContent>
        </Popover>
      </InputGroupAddon>
    </InputGroup>
  )
}
