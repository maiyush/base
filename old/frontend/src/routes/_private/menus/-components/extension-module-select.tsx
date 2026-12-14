import * as React from 'react'

import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useSessionQuery } from '#/hooks/use-session'
import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { EXTENSION_TYPE } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type { MenuExtensionRef } from '@lowcodejs/shared'

type ExtensionModuleSelectProps = {
  readonly label: string
  readonly value: MenuExtensionRef | null | undefined
  readonly onValueChange: (value: MenuExtensionRef | null) => void
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly required?: boolean
  readonly error?: string | null
}

function buildKey(ref: MenuExtensionRef | null | undefined): string {
  if (!ref) return ''
  return `${ref.pkg}::${ref.extensionId}`
}

function parseKey(key: string): MenuExtensionRef | null {
  if (!key) return null
  const [pkg, extensionId] = key.split('::')
  if (!pkg || !extensionId) return null
  return { pkg, extensionId }
}

export function ExtensionModuleSelect({
  label,
  value,
  onValueChange,
  placeholder = m.kit_extension_module_select_select_module(),
  disabled,
  required,
  error,
}: ExtensionModuleSelectProps): React.JSX.Element {
  const { data, isLoading } = useSessionQuery(activeExtensionsQueryOptions())

  const modules = (data ?? []).filter((e) => e.type === EXTENSION_TYPE.MODULE)

  // Only the name on the trigger; the list below also shows the pkg/id and the empty
  // state, so it is still drawn by the children.
  const moduleItems = modules.map((extension) => ({
    value: buildKey({
      pkg: extension.pkg,
      extensionId: extension.extensionId,
    }),
    label: extension.name,
  }))

  const selectedKey = buildKey(value)
  const isInvalid = Boolean(error)

  return (
    <Field
      data-slot="extension-module-select"
      data-testid="extension-module-select"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor="extension-module-select">
        {label} {required && <FieldRequiredMark />}
      </FieldLabel>
      <Select
        items={moduleItems}
        disabled={disabled || isLoading}
        value={selectedKey}
        onValueChange={(key) => onValueChange(parseKey(key))}
      >
        <SelectTrigger
          id="extension-module-select"
          aria-required={required || undefined}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {modules.length === 0 && (
            <div className="px-3 py-2 text-sm text-muted-foreground">
              {m.menus_extension_module_select_no_active_module_turn_one()}
            </div>
          )}
          <SelectGroup>
            {modules.map((extension) => (
              <SelectItem
                key={extension._id}
                value={buildKey({
                  pkg: extension.pkg,
                  extensionId: extension.extensionId,
                })}
              >
                {extension.name}
                <span className="ml-2 text-xs text-muted-foreground font-mono">
                  {extension.pkg}/{extension.extensionId}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {isInvalid && <FieldError errors={[{ message: error ?? '' }]} />}
    </Field>
  )
}
