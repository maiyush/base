import type { Icon } from '@phosphor-icons/react'
import {
  ArrowsDownUpIcon,
  CopyIcon,
  DatabaseIcon,
  FileMagnifyingGlassIcon,
  FlowArrowIcon,
  FunnelIcon,
  GlobeIcon,
  HouseIcon,
  KeyIcon,
  LinkIcon,
  PlugsConnectedIcon,
  PrinterIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WrenchIcon,
} from '@phosphor-icons/react'

/**
 * Icons an extension `manifest.json` can ask for by name.
 *
 * It was `import * as PhosphorIcons` filtered by `typeof`: the whole namespace
 * (4.5 MB) went into the `_private` layout chunk, and every authenticated page
 * paid for it to resolve half a dozen names. The explicit list is
 * what Vite can tree-shake. A new icon in an extension: add it here.
 */
const ICON_BY_NAME = {
  ArrowsDownUpIcon,
  CopyIcon,
  DatabaseIcon,
  FileMagnifyingGlassIcon,
  FlowArrowIcon,
  FunnelIcon,
  GlobeIcon,
  HouseIcon,
  KeyIcon,
  LinkIcon,
  PlugsConnectedIcon,
  PrinterIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WrenchIcon,
} satisfies Record<string, Icon>

function isKnownIcon(name: string): name is keyof typeof ICON_BY_NAME {
  return Object.hasOwn(ICON_BY_NAME, name)
}

/** Icon by name, with the wrench as the default. */
export function resolvePhosphorIcon(name: string | null | undefined): Icon {
  if (!name || !isKnownIcon(name)) return WrenchIcon
  return ICON_BY_NAME[name]
}
