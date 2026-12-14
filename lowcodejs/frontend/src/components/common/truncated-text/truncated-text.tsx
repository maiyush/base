import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { cn } from '#/lib/cn'

const DEFAULT_TEXT_MAX_LENGTH = 30

export function truncateText(
  value: string,
  maxLength = DEFAULT_TEXT_MAX_LENGTH,
): string {
  if (value.length <= maxLength) return value
  return `${value.slice(0, maxLength).trimEnd()}...`
}

type TruncatedTextProps = {
  readonly value: string
  readonly maxLength?: number
  readonly className?: string
}

export function TruncatedText({
  value,
  maxLength = DEFAULT_TEXT_MAX_LENGTH,
  className,
}: TruncatedTextProps): React.JSX.Element {
  const truncated = truncateText(value, maxLength)
  const shouldShowTooltip = truncated !== value

  if (!shouldShowTooltip) {
    return (
      <span className={cn('min-w-0 break-words', className)}>{truncated}</span>
    )
  }

  // The truncated text is visual only; screen reader and keyboard read the full value.
  return (
    <Tooltip>
      <TooltipTrigger
        delay={250}
        render={<span className={cn('min-w-0 break-words', className)} />}
      >
        <span aria-hidden="true">{truncated}</span>
        <span className="sr-only">{value}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-sm whitespace-normal text-left">
        {value}
      </TooltipContent>
    </Tooltip>
  )
}
