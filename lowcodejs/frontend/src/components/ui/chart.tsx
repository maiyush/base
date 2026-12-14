import * as React from 'react'
import * as RechartsPrimitive from 'recharts'

import { cn } from '#/lib/cn'
import type { CSSVariables } from '#/lib/cn'
import { isRecord } from '#/lib/payload-guard'
import { textOf } from '#/lib/text-of'
import type { Merge } from '@lowcodejs/shared'

// Format: { THEME_NAME: CSS_SELECTOR }
const THEMES = { light: '', dark: '.dark' } as const
// casa: typed theme names, so the theme lookup needs no `as` (typescript.md)
const THEME_NAMES = ['light', 'dark'] as const satisfies ReadonlyArray<
  keyof typeof THEMES
>

// casa: mapped type instead of `Record`; no `TooltipNameType` or `INITIAL_DIMENSION`
export type ChartConfig = {
  [k in string]: {
    label?: React.ReactNode
    icon?: React.ComponentType
  } & (
    | { color?: string; theme?: never }
    | { color?: never; theme: Record<keyof typeof THEMES, string> }
  )
}

type ChartContextProps = {
  config: ChartConfig
}

const ChartContext = React.createContext<ChartContextProps | null>(null)

function useChart(): ChartContextProps {
  const context = React.useContext(ChartContext)

  if (!context) {
    throw new Error('useChart must be used within a <ChartContainer />')
  }

  return context
}

function ChartContainer({
  id,
  className,
  children,
  config,
  ...props
  // casa: Merge instead of & for the props; no `initialDimension` prop
}: Merge<
  React.ComponentProps<'div'>,
  {
    readonly config: ChartConfig
    readonly children: React.ComponentProps<
      typeof RechartsPrimitive.ResponsiveContainer
    >['children']
  }
>): React.JSX.Element {
  const uniqueId = React.useId()
  // casa: `||`: an empty `id` falls back to the generated one
  const chartId = `chart-${id || uniqueId.replace(/:/g, '')}`

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          "[&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-radial-bar-background-sector]:fill-muted [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border flex aspect-video justify-center text-xs [&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-layer]:outline-hidden [&_.recharts-sector]:outline-hidden [&_.recharts-sector[stroke='#fff']]:stroke-transparent [&_.recharts-surface]:outline-hidden",
          className,
        )}
        {...props}
      >
        <ChartStyle
          id={chartId}
          config={config}
        />
        {/* casa: no `initialDimension` (older registry); resync needs a browser check */}
        <RechartsPrimitive.ResponsiveContainer>
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  )
}

// casa: the chart CSS is built from an allowlist: keys and colours that do not match are dropped
/**
 * The `id` and the config key become CSS identifiers; the color becomes a value.
 *
 * This is the only `dangerouslySetInnerHTML` in the repository, and all three
 * arrive raw inside a `<style>`: a key with `}` closes the rule and the rest of
 * the text becomes free CSS. Today every call site passes a literal, but `config`
 * is exactly what a dashboard built in the low-code would feed.
 *
 * The defense is an allowlist, not escaping: whatever does not match is dropped.
 * A CSS identifier only needs letters, digits, `_` and `-`; a color value also
 * needs space, `#`, `.`, `,`, `%`, `/` and parentheses (`hsl(var(--chart-1))`,
 * `oklch(0.5 0.1 20 / 50%)`). Outside that (`{`, `}`, `;`, `<`, `*`) there is
 * no legitimate color, only a context escape.
 */
const CSS_IDENTIFIER = /^[\w-]+$/
const CSS_COLOR_VALUE = /^[\w\s#.,%()/-]+$/

export function buildChartStyle(id: string, config: ChartConfig): string {
  if (!CSS_IDENTIFIER.test(id)) return ''

  const colorConfig = Object.entries(config).filter(
    ([key, itemConfig]) =>
      // casa: only CSS-safe keys reach the `style` tag
      CSS_IDENTIFIER.test(key) && (itemConfig.theme || itemConfig.color),
  )

  // casa: the CSS is a string; ChartStyle renders nothing when it is empty
  if (!colorConfig.length) return ''

  return THEME_NAMES.map(
    (theme) => `
${THEMES[theme]} [data-chart=${id}] {
${colorConfig
  .map(([key, itemConfig]) => {
    // casa: a colour outside CSS_COLOR_VALUE is dropped, not escaped
    const color = itemConfig.theme?.[theme] || itemConfig.color
    if (!color || !CSS_COLOR_VALUE.test(color)) return null
    return `  --color-${key}: ${color};`
  })
  .filter(Boolean)
  .join('\n')}
}
`,
  ).join('\n')
}

// casa: ChartStyle only renders the checked CSS string
const ChartStyle = ({
  id,
  config,
}: {
  readonly id: string
  readonly config: ChartConfig
}): React.JSX.Element | null => {
  const css = buildChartStyle(id, config)

  if (!css) {
    return null
  }

  // eslint-disable-next-line react/no-danger -- the CSS is built from the chart config, each colour checked against CSS_COLOR_VALUE, never from user HTML
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}

const ChartTooltip = RechartsPrimitive.Tooltip

function ChartTooltipContent({
  active,
  payload,
  className,
  indicator = 'dot',
  hideLabel = false,
  hideIndicator = false,
  label,
  labelFormatter,
  labelClassName,
  formatter,
  color,
  nameKey,
  labelKey,
  // casa: Merge instead of & for the props; recharts' `TooltipContentProps` with the fields it reads
}: Merge<
  Merge<
    Merge<
      Omit<React.ComponentProps<typeof RechartsPrimitive.Tooltip>, 'content'>,
      // Recharts 3: `payload`/`label` leave the Tooltip props and only reach the
      // content, injected by the Tooltip's `cloneElement`.
      Partial<
        Pick<
          RechartsPrimitive.TooltipContentProps<
            number | string,
            number | string
          >,
          'active' | 'payload' | 'label'
        >
      >
    >,
    React.ComponentProps<'div'>
  >,
  {
    readonly hideLabel?: boolean
    readonly hideIndicator?: boolean
    readonly indicator?: 'line' | 'dot' | 'dashed'
    readonly nameKey?: string
    readonly labelKey?: string
  }
>): React.JSX.Element | null {
  const { config } = useChart()

  // casa: a plain function instead of `useMemo` (the React Compiler memoizes)
  function computeTooltipLabel(): React.JSX.Element | null {
    if (hideLabel || !payload?.length) {
      return null
    }

    const [item] = payload
    // casa: textOf, not a template: `dataKey` may be a number or a function
    const key = textOf(labelKey || item?.dataKey || item?.name || 'value')
    const itemConfig = getPayloadConfigFromPayload(config, item, key)
    // casa: no ternary (typescript.md §13)
    let value: React.ReactNode = itemConfig?.label
    if (!labelKey && typeof label === 'string') {
      value = config[label]?.label || label
    }

    if (labelFormatter) {
      return (
        <div className={cn('font-medium', labelClassName)}>
          {labelFormatter(value, payload)}
        </div>
      )
    }

    if (!value) {
      return null
    }

    return <div className={cn('font-medium', labelClassName)}>{value}</div>
  }
  const tooltipLabel = computeTooltipLabel()

  if (!active || !payload?.length) {
    return null
  }

  const nestLabel = payload.length === 1 && indicator !== 'dot'

  return (
    <div
      className={cn(
        // casa: older registry tooltip classes (`min-w-[8rem]`); resync needs a browser check
        'border-border/50 bg-background grid min-w-[8rem] items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl',
        className,
      )}
    >
      {/* casa: no ternary (typescript.md §13) */}
      {!nestLabel && tooltipLabel}
      <div className="grid gap-1.5">
        {payload
          .filter((item) => item.type !== 'none')
          .map((item, index) => {
            // casa: textOf, not a template: `dataKey` may be a number or a function
            const key = textOf(nameKey || item.name || item.dataKey || 'value')
            const itemConfig = getPayloadConfigFromPayload(config, item, key)
            // casa: the recharts `payload` is `any`; its `fill` is read as unknown
            const rowPayload: unknown = item.payload
            let payloadFill: unknown
            if (isRecord(rowPayload)) payloadFill = rowPayload.fill
            let indicatorColor = color
            if (!indicatorColor && typeof payloadFill === 'string')
              indicatorColor = payloadFill
            if (!indicatorColor) indicatorColor = item.color
            const ItemIcon = itemConfig?.icon
            // casa: no ternary (typescript.md §13)
            let formatted: React.ReactNode = null
            let hasFormatter = false
            if (formatter && item?.value !== undefined && item.name) {
              hasFormatter = true
              formatted = formatter(
                item.value,
                item.name,
                item,
                index,
                // casa: the whole tooltip payload, as recharts' Formatter declares
                payload,
              )
            }

            return (
              <div
                key={index}
                className={cn(
                  '[&>svg]:text-muted-foreground flex w-full flex-wrap items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5',
                  indicator === 'dot' && 'items-center',
                )}
              >
                {/* casa: no ternary (typescript.md §13) */}
                {hasFormatter && formatted}
                {!hasFormatter && (
                  <>
                    {/* casa: no ternary (typescript.md §13) */}
                    {ItemIcon !== undefined && <ItemIcon />}
                    {ItemIcon === undefined && !hideIndicator && (
                      <div
                        className={cn(
                          'shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)',
                          {
                            'h-2.5 w-2.5': indicator === 'dot',
                            'w-1': indicator === 'line',
                            'w-0 border-[1.5px] border-dashed bg-transparent':
                              indicator === 'dashed',
                            'my-0.5': nestLabel && indicator === 'dashed',
                          },
                        )}
                        // casa: typed CSS variables instead of `as React.CSSProperties` (typescript.md: no `as`)
                        style={indicatorStyle(indicatorColor)}
                      />
                    )}
                    <div
                      className={cn(
                        'flex flex-1 justify-between leading-none',
                        // casa: class object instead of a ternary (frontend.md §6)
                        { 'items-end': nestLabel, 'items-center': !nestLabel },
                      )}
                    >
                      <div className="grid gap-1.5">
                        {/* casa: no ternary (typescript.md §13) */}
                        {nestLabel && tooltipLabel}
                        <span className="text-muted-foreground">
                          {/* casa: `||`: an empty label falls back to the series name */}
                          {itemConfig?.label || item.name}
                        </span>
                      </div>
                      {/* `!= null`, not truthy: 0 is a value, and it vanished from the tooltip. */}
                      {/* casa: the value shows when it is 0, and only when there is one */}
                      {item.value != null && (
                        <span className="text-foreground font-mono font-medium tabular-nums">
                          {item.value.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )
          })}
      </div>
    </div>
  )
}

const ChartLegend = RechartsPrimitive.Legend

function ChartLegendContent({
  className,
  hideIcon = false,
  payload,
  verticalAlign = 'bottom',
  nameKey,
  // casa: Merge instead of & for the props (typescript.md rule)
}: Merge<
  Merge<
    React.ComponentProps<'div'>,
    Partial<
      Pick<
        RechartsPrimitive.DefaultLegendContentProps,
        'payload' | 'verticalAlign'
      >
    >
  >,
  {
    readonly hideIcon?: boolean
    readonly nameKey?: string
  }
>): React.JSX.Element | null {
  const { config } = useChart()

  if (!payload?.length) {
    return null
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center gap-4',
        // casa: no ternary (typescript.md §13)
        { 'pb-3': verticalAlign === 'top', 'pt-3': verticalAlign !== 'top' },
        className,
      )}
    >
      {payload
        .filter((item) => item.type !== 'none')
        .map((item, index) => {
          // casa: textOf, not a template: `dataKey` may be a number or a function
          const key = textOf(nameKey || item.dataKey || 'value')
          const itemConfig = getPayloadConfigFromPayload(config, item, key)
          // casa: no ternary (typescript.md §13)
          let ItemIcon = itemConfig?.icon
          if (hideIcon) ItemIcon = undefined

          return (
            <div
              key={index}
              className={cn(
                '[&>svg]:text-muted-foreground flex items-center gap-1.5 [&>svg]:h-3 [&>svg]:w-3',
              )}
            >
              {/* casa: no ternary (typescript.md §13) */}
              {ItemIcon !== undefined && <ItemIcon />}
              {ItemIcon === undefined && (
                <div
                  className="h-2 w-2 shrink-0 rounded-[2px]"
                  style={{
                    backgroundColor: item.color,
                  }}
                />
              )}
              {itemConfig?.label}
            </div>
          )
        })}
    </div>
  )
}

// casa: indicator colour through typed CSS variables (no `as`)
/** The series color comes in through a CSS variable, read by the indicator classes. */
function indicatorStyle(color: string | undefined): CSSVariables {
  return { '--color-bg': color, '--color-border': color }
}

// casa: reads a text key without `as` (typescript.md)
/** The value of `key` in `source`, when it is text. */
function readStringKey(source: object, key: string): string | undefined {
  const value: unknown = Reflect.get(source, key)
  if (typeof value === 'string') return value
  return undefined
}

// Helper to extract item config from a payload.
function getPayloadConfigFromPayload(
  config: ChartConfig,
  payload: unknown,
  key: string,
  // casa: explicit return type (eslint explicit-function-return-type)
): ChartConfig[string] | undefined {
  if (typeof payload !== 'object' || payload === null) {
    return undefined
  }

  // casa: no ternary (typescript.md §13)
  let payloadPayload: object | undefined
  if (
    'payload' in payload &&
    typeof payload.payload === 'object' &&
    payload.payload !== null
  ) {
    payloadPayload = payload.payload
  }

  let configLabelKey: string = key
  // casa: label key read without `as`, own key before the nested one
  const ownLabelKey = readStringKey(payload, key)
  const nestedLabelKey = payloadPayload && readStringKey(payloadPayload, key)

  if (ownLabelKey !== undefined) {
    configLabelKey = ownLabelKey
  } else if (nestedLabelKey !== undefined) {
    configLabelKey = nestedLabelKey
  }

  // casa: no ternary (typescript.md §13)
  if (configLabelKey in config) return config[configLabelKey]
  return config[key]
}

export {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartStyle,
  ChartTooltip,
  ChartTooltipContent,
}
