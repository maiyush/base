import React, { Suspense } from 'react'
import { ErrorBoundary } from 'react-error-boundary'

import { useSessionQuery } from '#/hooks/use-session'
import type { ActiveExtension } from '#/integrations/tanstack-query/queries/extension'
import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { EXTENSION_TYPE } from '#/lib/entity'
import { loadExtensionEntry } from '#/lib/extensions-registry'
import type { ExtensionEntryType } from '#/lib/extensions-registry'
import { shapeGuard } from '#/lib/payload-guard'
import type { JsonObject } from '@lowcodejs/shared'

/** The entry folder in the bundle per extension type; an unknown type is a plugin. */
const EXTENSION_FOLDER: Record<string, ExtensionEntryType | undefined> = {
  [EXTENSION_TYPE.PLUGIN]: 'plugins',
  [EXTENSION_TYPE.MODULE]: 'modules',
  [EXTENSION_TYPE.TOOL]: 'tools',
} satisfies Record<
  (typeof EXTENSION_TYPE)[keyof typeof EXTENSION_TYPE],
  ExtensionEntryType
>

function extensionTypeToFolder(type: string): ExtensionEntryType {
  return EXTENSION_FOLDER[type] ?? 'plugins'
}

/**
 * The props the screen hands to the extension component. Each slot defines which
 * fields it fills: the catalog is each `<ExtensionSlot id=...>` in the core JSX, with
 * the `context` it passes. A genuine boundary: the component is resolved at
 * runtime by the registry, so the shape is only known by the screen/extension pair
 * -- it may carry an entity, a callback or JSON.
 */
export type ExtensionSlotContext = Record<string, unknown>

/** The `table` a slot context carries, read by the one field the gate needs. */
const isTableRef = shapeGuard<{ _id: string }>({ _id: 'string' })

type ExtensionEntryComponent =
  React.ComponentType<ExtensionSlotContext> | React.ComponentType<JsonObject>

type LazyEntry = React.LazyExoticComponent<ExtensionEntryComponent>

// One `React.lazy` per extension and per fallback, created once and kept outside
// the render: a component created during render changes identity and remounts
// (react.dev/reference/eslint-plugin-react-hooks/lints/static-components).
const lazyEntries = new WeakMap<
  React.ComponentType<ExtensionSlotContext>,
  Map<string, LazyEntry>
>()

/**
 * The extension component, loaded on demand by the registry. Without an entry in the
 * bundle, `Fallback` — with the same props signature as Entry, so
 * `React.lazy` resolves a single component type. The same extension always returns
 * the same component.
 */
export function lazyExtensionEntry(
  pkg: string,
  kind: ExtensionEntryType,
  id: string,
  Fallback: React.ComponentType<ExtensionSlotContext>,
): LazyEntry {
  let byKey = lazyEntries.get(Fallback)
  if (!byKey) {
    byKey = new Map()
    lazyEntries.set(Fallback, byKey)
  }
  const key = `${pkg}/${kind}/${id}`
  const cached = byKey.get(key)
  if (cached) return cached

  const created = React.lazy<ExtensionEntryComponent>(async () => {
    const Entry = await loadExtensionEntry(pkg, kind, id)
    if (!Entry) return { default: Fallback }
    return { default: Entry }
  })
  byKey.set(key, created)
  return created
}

function RenderNothing(): null {
  return null
}

type ExtensionSlotProps = {
  /** Slot identifier (e.g. "table.actions"). The plugin is rendered if this id is in the manifest `placement.slots`. */
  readonly id: string
  /** Props spread onto the extension component. */
  readonly context?: ExtensionSlotContext
}

function isPluginAllowedForTable(
  plugin: ActiveExtension,
  tableId: string | null,
): boolean {
  // Without a focused table, a global slot allows any plugin
  if (!tableId) return true
  // Table scope is a PLUGIN thing: the API only accepts it for plugins, and a TOOL
  // is born with `none` with no way to change it -- filtering by it made it vanish from every
  // table (e.g. "Transcrever documento" on the new record).
  if (plugin.type !== EXTENSION_TYPE.PLUGIN) return true
  if (plugin.tableScope.mode === 'all') return true
  return plugin.tableScope.tableIds.includes(tableId)
}

type ExtensionPluginRenderProps = {
  readonly plugin: ActiveExtension
  readonly slot: string
  readonly context: ExtensionSlotContext
}

function ExtensionPluginRender({
  plugin,
  slot,
  context,
}: ExtensionPluginRenderProps): React.JSX.Element {
  // Manifest registered but the React entry does not exist in the bundle: it does not break the
  // slot, it just renders nothing.
  const Component = lazyExtensionEntry(
    plugin.pkg,
    extensionTypeToFolder(plugin.type),
    plugin.extensionId,
    RenderNothing,
  )

  // One ErrorBoundary per plugin: the render error (or the chunk import error) of
  // an extension went up to the route boundary and brought down the whole table
  // screen -- a third-party plugin became a single point of failure of the core. Now
  // only its slot goes away. The error caught by the boundary React already reports through the
  // root `onCaughtError`, which by default goes to the console with the component
  // stack (react.dev/reference/react-dom/client/hydrateRoot).
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        {/* eslint-disable-next-line react-hooks/static-components -- module-level component from the lazyExtensionEntry cache, one identity per extension (the doc's 'reference existing component'); the lint cannot see through the call */}
        <Component
          slot={slot}
          {...context}
        />
      </Suspense>
    </ErrorBoundary>
  )
}

/**
 * Renders every plugin enabled for slot `id`. Filtering by
 * `tableScope` happens in here because the `context` is what knows which
 * table is in focus; keeps the `useExtensionsActiveList` hook simple and
 * reusable.
 */
export function ExtensionSlot({
  id,
  context = {},
}: ExtensionSlotProps): React.JSX.Element {
  const { data: extensions } = useSessionQuery(activeExtensionsQueryOptions())

  const tableId = ((): string | null => {
    // context is a bag of slot props (shape varies per slot); a one-off narrow.
    const candidate = context.table
    if (!isTableRef(candidate)) return null
    return candidate._id
  })()

  const plugins = (extensions ?? []).filter((extension) => {
    if (!extension.slots.includes(id)) return false
    return isPluginAllowedForTable(extension, tableId)
  })

  if (plugins.length === 0) return <></>

  return (
    <>
      {plugins.map((plugin) => (
        <ExtensionPluginRender
          key={plugin._id}
          plugin={plugin}
          slot={id}
          context={context}
        />
      ))}
    </>
  )
}
