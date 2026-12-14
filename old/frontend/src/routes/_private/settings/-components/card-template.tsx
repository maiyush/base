import { PaletteIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { useWatch } from 'react-hook-form'

import { FieldGroup } from '#/components/ui/field'
import { Env } from '#/env'
import { templatesQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { cn } from '#/lib/cn'
import { templateVariables } from '#/lib/template-style'
import { m } from '#/paraglide/messages.js'
import type { TemplateSummary } from '@lowcodejs/shared'

import type { SettingsCardProps } from './settings-constants'
import { TEMPLATE_INHERIT } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsSelectField, SettingsTextField } from './settings-text-field'

const RADIUS_ITEMS = [
  {
    get label(): string {
      return m.settings_template_from_template()
    },
    value: TEMPLATE_INHERIT,
  },
  {
    get label(): string {
      return m.settings_template_radius_square()
    },
    value: '0rem',
  },
  {
    get label(): string {
      return m.settings_template_radius_subtle()
    },
    value: '0.25rem',
  },
  {
    get label(): string {
      return m.settings_template_radius_default()
    },
    value: '0.45rem',
  },
  {
    get label(): string {
      return m.settings_template_radius_soft()
    },
    value: '0.75rem',
  },
  {
    get label(): string {
      return m.settings_template_radius_round()
    },
    value: '1rem',
  },
] as const

function previewUrl(template: TemplateSummary): string | null {
  if (!template.previewUrl) return null
  return `${Env.API_URL}${template.previewUrl}`
}

export function TemplateCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  const templates = useQuery(templatesQueryOptions())
  const [selected, primaryColor, radius, fontSans] = useWatch({
    control: form.control,
    name: [
      'TEMPLATE',
      'TEMPLATE_PRIMARY_COLOR',
      'TEMPLATE_RADIUS',
      'TEMPLATE_FONT_SANS',
    ],
  })

  const catalog = templates.data ?? []
  const current = catalog.find((template) => template.id === selected)
  const customizable = current?.customizable ?? []

  function choose(template: TemplateSummary): void {
    form.setValue('TEMPLATE', template.id, { shouldDirty: true })
    // The adjustment belongs to the template: on a switch it goes back to what the new theme defines.
    form.setValue('TEMPLATE_PRIMARY_COLOR', '', { shouldDirty: true })
    form.setValue('TEMPLATE_RADIUS', TEMPLATE_INHERIT, { shouldDirty: true })
    form.setValue('TEMPLATE_FONT_SANS', TEMPLATE_INHERIT, { shouldDirty: true })
  }

  const fontItems = [
    { label: m.settings_template_from_template(), value: TEMPLATE_INHERIT },
    ...(current?.fonts ?? []).map((family) => ({
      label: family,
      value: family,
    })),
  ]

  let radiusValue: string | null = radius
  if (radius === TEMPLATE_INHERIT) radiusValue = null
  let fontValue: string | null = fontSans
  if (fontSans === TEMPLATE_INHERIT) fontValue = null

  const preview = templateVariables({
    primaryColor: primaryColor.trim() || null,
    radius: radiusValue,
    fontSans: fontValue,
  })

  return (
    <SettingsCard
      icon={PaletteIcon}
      title={m.settings_template_title()}
      description={m.settings_template_description_edit()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        {templates.isError && (
          <p
            role="alert"
            className="text-destructive text-sm"
          >
            {m.settings_template_load_error()}
          </p>
        )}
        <div
          role="radiogroup"
          aria-label={m.settings_template_title()}
          className="grid gap-3 sm:grid-cols-2"
          data-testid="settings-template-grid"
        >
          {catalog.map((template) => {
            const image = previewUrl(template)
            return (
              <button
                key={template.id}
                type="button"
                role="radio"
                aria-checked={template.id === selected}
                disabled={isDisabled}
                data-testid={`settings-template-${template.id}`}
                onClick={() => choose(template)}
                className={cn(
                  'focus-visible:ring-ring/50 flex flex-col gap-2 rounded-lg border p-3 text-left outline-none focus-visible:ring-3',
                  {
                    'border-primary ring-primary ring-1':
                      template.id === selected,
                  },
                )}
              >
                {image && (
                  <img
                    src={image}
                    alt={m.settings_template_preview_alt({
                      name: template.name,
                    })}
                    loading="lazy"
                    className="aspect-video w-full rounded border object-cover object-top"
                  />
                )}
                <span className="text-sm font-medium">{template.name}</span>
                <span className="text-muted-foreground text-xs">
                  {template.author} · v{template.version}
                </span>
                {template.description && (
                  <span className="text-muted-foreground text-xs">
                    {template.description}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {customizable.includes('primary') && (
          <SettingsTextField
            control={form.control}
            name="TEMPLATE_PRIMARY_COLOR"
            label={m.settings_template_primary_color()}
            description={m.settings_template_primary_color_description()}
            placeholder="#1e3a8a"
            testId="settings-template-primary"
            disabled={isDisabled}
          />
        )}
        {customizable.includes('radius') && (
          <SettingsSelectField
            control={form.control}
            name="TEMPLATE_RADIUS"
            label={m.settings_template_radius()}
            placeholder={m.settings_template_select()}
            testId="settings-template-radius"
            disabled={isDisabled}
            items={RADIUS_ITEMS}
          />
        )}
        {customizable.includes('fontSans') && (
          <SettingsSelectField
            control={form.control}
            name="TEMPLATE_FONT_SANS"
            label={m.settings_template_font()}
            placeholder={m.settings_template_select()}
            testId="settings-template-font"
            disabled={isDisabled}
            items={fontItems}
          />
        )}

        <div
          data-testid="settings-template-preview"
          aria-label={m.settings_template_preview_label()}
          style={preview}
          className="bg-card flex items-center gap-3 border p-3"
        >
          <span
            className="text-sm"
            style={{ fontFamily: 'var(--font-geist-sans)' }}
          >
            {m.settings_template_preview_label()}
          </span>
          <span
            className="px-3 py-1.5 text-sm"
            style={{
              background: 'var(--primary)',
              color: 'var(--primary-foreground)',
              borderRadius: 'var(--radius)',
            }}
          >
            {m.settings_template_preview_button()}
          </span>
        </div>
      </FieldGroup>
    </SettingsCard>
  )
}
