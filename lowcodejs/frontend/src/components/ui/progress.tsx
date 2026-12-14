import { Progress as ProgressPrimitive } from '@base-ui/react/progress'

import { cn } from '#/lib/cn'

// casa: Progress is composed by the caller (Track and Indicator as children); the registry nests a fixed track
/**
 * Progress bar.
 *
 * The width calculation belongs to the primitive: Base UI `Indicator` writes
 * `width: {percent}%` in its own style from the Root `value`/`min`/`max`, and
 * `value: null` makes the bar indeterminate. That is why `Track` needs nothing
 * beyond clipping the child.
 *
 * `Value` **divides by 100**: without `format`, the primitive formats `value / 100`
 * as a percentage, so `value={42}` prints "42%". The consequence is that
 * `value`/`max` in the `processed`/`total` style draws the right bar and writes the
 * wrong label; pass the already computed percentage, as both screens do.
 *
 * It absorbs the bar that was inline in `import-csv-dialog.tsx`. The one in the
 * `file-upload.tsx` item **stays where it is**: it is three variants (`circular`,
 * `fill`, `linear`) over its own `useRender`, with the `aria-value*` already written
 * by hand; another shape, not another copy of this one.
 */
function Progress({
  className,
  ...props
}: ProgressPrimitive.Root.Props): React.JSX.Element {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      // casa: label and value stacked above the bar (`flex-col`)
      className={cn('flex flex-col gap-1.5', className)}
      {...props}
    />
  )
}

function ProgressTrack({
  className,
  ...props
}: ProgressPrimitive.Track.Props): React.JSX.Element {
  return (
    <ProgressPrimitive.Track
      data-slot="progress-track"
      className={cn(
        // casa: `h-2` track; resync needs a browser check
        'relative h-2 w-full overflow-hidden rounded-full bg-muted',
        className,
      )}
      {...props}
    />
  )
}

function ProgressIndicator({
  className,
  ...props
}: ProgressPrimitive.Indicator.Props): React.JSX.Element {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn(
        // casa: width transition with `motion-reduce` (frontend.md §10.5) and an indeterminate state
        'h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none',
        // Indeterminate has no width: the primitive omits the style, so the
        // bar disappears. The animation only applies in that state.
        'data-[status=indeterminate]:w-1/3 data-[status=indeterminate]:animate-pulse motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  )
}

// casa: ProgressValue before ProgressLabel, with its own classes (no `ml-auto`)
function ProgressValue({
  className,
  ...props
}: ProgressPrimitive.Value.Props): React.JSX.Element {
  return (
    <ProgressPrimitive.Value
      data-slot="progress-value"
      className={cn('text-sm tabular-nums text-muted-foreground', className)}
      {...props}
    />
  )
}

function ProgressLabel({
  className,
  ...props
}: ProgressPrimitive.Label.Props): React.JSX.Element {
  return (
    <ProgressPrimitive.Label
      data-slot="progress-label"
      className={cn('text-sm font-medium', className)}
      {...props}
    />
  )
}

export {
  Progress,
  ProgressTrack,
  ProgressIndicator,
  ProgressValue,
  ProgressLabel,
}
