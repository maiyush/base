import React from 'react'
import { useFormState } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import { FieldDescription } from '#/components/ui/field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { m } from '#/paraglide/messages.js'
import { z } from '@lowcodejs/shared'
import type { Infer, WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { FieldCodeEditor } from './field-code-editor'

/** One hook: async IIFE code with the API's ceiling, or nothing. */
function methodBody(): z.ZodOptional<z.ZodNullable<z.ZodString>> {
  return FormSchema.asyncIife().max(100_000).nullable().optional()
}

/**
 * The form of the three hooks; they travel inside
 * `WorkspaceTableUpdateValidator` (`methods.<hook>.code`). No default on any
 * field: with it the schema input type diverges from the output one.
 */
export const TableMethodsFormValidator = z.object({
  onLoad: methodBody(),
  beforeSave: methodBody(),
  afterSave: methodBody(),
})

export type TableMethodsFormValues = Infer<typeof TableMethodsFormValidator>

export const tableMethodsFormDefaultValues: TableMethodsFormValues = {
  onLoad: '',
  beforeSave: '',
  afterSave: '',
}

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const TABLE_METHODS_FORM_FIELDS = [
  'onLoad',
  'beforeSave',
  'afterSave',
] as const

/** The three tabs: the hook, the tab and editor label, and what it does. */
type MethodName = (typeof TABLE_METHODS_FORM_FIELDS)[number]

const METHOD_TABS: ReadonlyArray<{
  readonly name: MethodName
  readonly tab: string
  readonly label: string
  readonly description: string
}> = [
  {
    name: 'onLoad',
    get tab(): string {
      return m.tables_methods_on_load_tab()
    },
    get label(): string {
      return m.tables_methods_on_load_label()
    },
    get description(): string {
      return m.tables_methods_on_load_description()
    },
  },
  {
    name: 'beforeSave',
    get tab(): string {
      return m.tables_methods_before_save_tab()
    },
    get label(): string {
      return m.tables_methods_before_save_label()
    },
    get description(): string {
      return m.tables_methods_before_save_description()
    },
  },
  {
    name: 'afterSave',
    get tab(): string {
      return m.tables_methods_after_save_tab()
    },
    get label(): string {
      return m.tables_methods_after_save_label()
    },
    get description(): string {
      return m.tables_methods_after_save_description()
    },
  },
]

export function MethodsFormFields({
  form,
  table,
}: {
  readonly form: UseFormReturn<TableMethodsFormValues>
  readonly table: WorkspaceTableShowResponse | null
}): React.JSX.Element {
  const [tab, setTab] = React.useState<string>('onLoad')
  const { errors } = useFormState({ control: form.control })

  // The error only shows inside its tab: with it on a hidden tab, saving did
  // nothing visible. Goes to the first tab with an error, unless the
  // open one also has one. During render, when the set of errors
  // changes, with no effect (react.dev/learn/you-might-not-need-an-effect).
  const byTab: Record<MethodName, unknown> = {
    onLoad: errors.onLoad,
    beforeSave: errors.beforeSave,
    afterSave: errors.afterSave,
  }
  const [seenErrors, setSeenErrors] = React.useState(byTab)
  if (
    TABLE_METHODS_FORM_FIELDS.some((name) => seenErrors[name] !== byTab[name])
  ) {
    setSeenErrors(byTab)
    const first = TABLE_METHODS_FORM_FIELDS.find((name) => byTab[name])
    const open = TABLE_METHODS_FORM_FIELDS.find((name) => name === tab)
    if (first && !(open && byTab[open])) setTab(first)
  }

  return (
    <div
      className="p-2"
      data-testid="methods-form"
    >
      <p className="text-sm text-muted-foreground mb-4">
        {m.tables_methods_form_configure_javascript_scripts_run_different()}
      </p>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(String(value))}
        className="w-full"
      >
        <TabsList className="w-full">
          {METHOD_TABS.map((method) => (
            <TabsTrigger
              key={method.name}
              value={method.name}
            >
              {method.tab}
            </TabsTrigger>
          ))}
        </TabsList>

        {METHOD_TABS.map((method) => (
          <TabsContent
            key={method.name}
            value={method.name}
            className="mt-4"
          >
            <AppField
              name={method.name}
              control={form.control}
            >
              <FieldCodeEditor
                label={method.label}
                table={table ?? undefined}
                hook={method.name}
              />
            </AppField>
            <FieldDescription className="mt-2 last:mt-2">
              {method.description}
            </FieldDescription>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
