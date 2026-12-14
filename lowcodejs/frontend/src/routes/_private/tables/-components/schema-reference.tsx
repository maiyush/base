import React from 'react'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { m } from '#/paraglide/messages.js'

/** Text read on the fly, in the current language (`i18n.md` §2). */
type Text = () => string

type Section = {
  readonly id: string
  readonly title: Text
  readonly description: Text
  readonly items: ReadonlyArray<{
    readonly name: string
    readonly hint?: Text
  }>
}

// `name` is the value that goes in the YAML (code): it stays literal; the hint is text.
const SECTIONS: ReadonlyArray<Section> = [
  {
    id: 'types',
    title: m.tables_schema_reference_types_title,
    description: m.tables_schema_reference_types_description,
    items: [
      { name: 'TEXT_SHORT', hint: m.tables_schema_reference_type_text_short },
      { name: 'TEXT_LONG', hint: m.tables_schema_reference_type_text_long },
      { name: 'DATE', hint: m.tables_schema_reference_type_date },
      { name: 'DROPDOWN', hint: m.tables_schema_reference_type_dropdown },
      { name: 'FILE', hint: m.tables_schema_reference_type_file },
      { name: 'USER', hint: m.tables_schema_reference_type_user },
      { name: 'USER_GROUP', hint: m.tables_schema_reference_type_user_group },
      { name: 'CATEGORY', hint: m.tables_schema_reference_type_category },
      {
        name: 'RELATIONSHIP',
        hint: m.tables_schema_reference_type_relationship,
      },
    ],
  },
  {
    id: 'formats',
    title: m.tables_schema_reference_formats_title,
    description: m.tables_schema_reference_formats_description,
    items: [
      { name: 'ALPHA_NUMERIC', hint: () => 'TEXT_SHORT' },
      { name: 'INTEGER', hint: m.tables_schema_reference_format_integer },
      { name: 'DECIMAL', hint: m.tables_schema_reference_format_decimal },
      { name: 'URL', hint: () => 'TEXT_SHORT' },
      { name: 'EMAIL', hint: () => 'TEXT_SHORT' },
      { name: 'PASSWORD', hint: () => 'TEXT_SHORT' },
      { name: 'PHONE', hint: () => 'TEXT_SHORT' },
      { name: 'CNPJ', hint: () => 'TEXT_SHORT' },
      { name: 'CPF', hint: () => 'TEXT_SHORT' },
      { name: 'RICH_TEXT', hint: () => 'TEXT_LONG' },
      { name: 'PLAIN_TEXT', hint: () => 'TEXT_LONG' },
      { name: 'DD_MM_YYYY', hint: () => 'DATE: 31/12/2025' },
      { name: 'MM_DD_YYYY', hint: () => 'DATE: 12/31/2025' },
      { name: 'YYYY_MM_DD', hint: () => 'DATE: 2025/12/31' },
      {
        name: 'DD_MM_YYYY_HH_MM_SS',
        hint: m.tables_schema_reference_format_with_time,
      },
    ],
  },
  {
    id: 'styles',
    title: m.tables_schema_reference_styles_title,
    description: m.tables_schema_reference_styles_description,
    items: [
      { name: 'LIST', hint: m.tables_schema_reference_style_list },
      { name: 'GALLERY' },
      { name: 'CARD' },
      { name: 'MOSAIC' },
      { name: 'KANBAN' },
      { name: 'CALENDAR' },
      { name: 'GANTT' },
      { name: 'DOCUMENT' },
      { name: 'FORUM' },
    ],
  },
  {
    id: 'visibility',
    title: m.tables_schema_reference_visibility_title,
    description: m.tables_schema_reference_visibility_description,
    items: [
      { name: 'PRIVATE', hint: m.tables_schema_reference_visibility_private },
      {
        name: 'RESTRICTED',
        hint: m.tables_schema_reference_visibility_restricted,
      },
      { name: 'OPEN', hint: m.tables_schema_reference_visibility_open },
      { name: 'FORM', hint: m.tables_schema_reference_visibility_form },
      { name: 'PUBLIC', hint: m.tables_schema_reference_visibility_public },
    ],
  },
  {
    id: 'properties',
    title: m.tables_schema_reference_properties_title,
    description: m.tables_schema_reference_properties_description,
    items: [
      {
        name: 'required: true',
        hint: m.tables_schema_reference_property_required,
      },
      {
        name: 'multiple: true',
        hint: m.tables_schema_reference_property_multiple,
      },
      {
        name: 'showInFilter: true',
        hint: m.tables_schema_reference_property_show_in_filter,
      },
      {
        name: 'permissions: { list, form, detail }',
        hint: () =>
          m.tables_schema_reference_property_permissions({
            shape: '{ kind: PUBLIC | NOBODY | GROUP, group }',
          }),
      },
      {
        name: 'defaultValue: "..."',
        hint: m.tables_schema_reference_property_default_value,
      },
    ],
  },
]

export function SchemaReference(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {m.tables_schema_reference_reference()}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {m.tables_schema_reference_types_properties_accepted_yaml_click()}
        </p>
      </div>

      {/* Design system Accordion: the raw <button>s had no
          aria-expanded nor linked the panel to the trigger. */}
      <Accordion
        multiple
        defaultValue={['types']}
        className="gap-2"
      >
        {SECTIONS.map((section) => (
          <AccordionItem
            key={section.id}
            value={section.id}
            className="rounded-md border bg-card/40 overflow-hidden"
          >
            <AccordionTrigger className="px-3 py-2 text-xs font-semibold hover:bg-accent/40 hover:no-underline">
              {section.title()}
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-1 px-3 pb-2">
              <p className="text-caption text-muted-foreground mb-1">
                {section.description()}
              </p>
              {section.items.map((item) => (
                <div
                  key={item.name}
                  className="flex flex-col gap-0.5 rounded px-1.5 py-1 hover:bg-accent/30"
                >
                  <code className="text-caption font-mono text-foreground">
                    {item.name}
                  </code>
                  {item.hint && (
                    <span className="text-caption text-muted-foreground leading-tight">
                      {item.hint()}
                    </span>
                  )}
                </div>
              ))}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  )
}
