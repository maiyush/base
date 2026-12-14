import { InfoIcon } from '@phosphor-icons/react'
import type * as React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { API_DOCUMENTATION, TUTORIALS } from './tutorial-content'
import type {
  HookType,
  TutorialContent,
  TutorialSection,
} from './tutorial-content'

type CodeEditorInfoModalProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    readonly table?: WorkspaceTableShowResponse
    readonly label?: string
    readonly hook?: HookType
  }
>

function DocSection({
  section,
}: {
  readonly section: TutorialSection
}): React.JSX.Element {
  return (
    <div>
      <h3 className="font-semibold mb-2 text-base">{section.title()}</h3>
      <p className="text-muted-foreground mb-3">{section.description()}</p>
      <div className="flex flex-col gap-3">
        {section.examples.map((example, exIdx) => (
          <div
            key={exIdx}
            className="bg-muted p-3 rounded-md"
          >
            <p className="font-medium mb-1">{example.title()}</p>
            <pre className="bg-background p-2 rounded text-xs overflow-x-auto">
              <code>{example.code}</code>
            </pre>
            <p className="text-muted-foreground text-xs mt-2">
              {example.description()}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

export function CodeEditorInfoModal({
  ref,
  table,
  label = m.kit_code_editor_info_modal_javascript_editor(),
  hook,
  ...rest
}: CodeEditorInfoModalProps): React.JSX.Element {
  let tutorialContent: TutorialContent | null = null
  if (hook) tutorialContent = TUTORIALS[hook]

  return (
    <Dialog>
      <DialogTrigger
        aria-label={m.tables_code_editor_info_modal_api_reference()}
        render={
          <Button
            data-testid="code-editor-info-btn"
            type="button"
            variant="ghost"
            size="icon-sm"
          />
        }
        {...rest}
        ref={ref}
      >
        <InfoIcon />
      </DialogTrigger>
      <DialogContent
        data-slot="code-editor-info-modal"
        data-testid="code-editor-info-modal"
        className="flex flex-col py-4 px-6 gap-5 sm:max-w-dialog-wide sm:max-h-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {m.tables_code_editor_info_modal_tutorial({ label })}
          </DialogTitle>
          <DialogDescription>
            {tutorialContent?.subtitle() ??
              m.tables_code_editor_info_modal_learn_how_use_javascript_editor()}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          defaultValue="api"
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="api">
              {m.tables_code_editor_info_modal_api()}
            </TabsTrigger>
            <TabsTrigger value="examples">
              {m.tables_code_editor_info_modal_examples()}
            </TabsTrigger>
            <TabsTrigger value="fields">
              {m.tables_code_editor_info_modal_fields()}
            </TabsTrigger>
          </TabsList>

          <ScrollArea className="h-panel mt-4">
            <TabsContent
              value="api"
              className="flex flex-col gap-6 text-sm pr-4"
            >
              {API_DOCUMENTATION.map((section, idx) => (
                <DocSection
                  key={idx}
                  section={section}
                />
              ))}
            </TabsContent>

            <TabsContent
              value="examples"
              className="flex flex-col gap-6 text-sm pr-4"
            >
              {tutorialContent &&
                tutorialContent.sections.map((section, idx) => (
                  <DocSection
                    key={idx}
                    section={section}
                  />
                ))}
              {!tutorialContent && (
                <Empty>
                  <EmptyHeader>
                    <EmptyDescription>
                      {m.tables_code_editor_info_modal_select_hook_type_onload_beforesave()}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </TabsContent>

            <TabsContent
              value="fields"
              className="flex flex-col gap-6 text-sm pr-4"
            >
              <div>
                <h3 className="font-semibold mb-2 text-base">
                  {m.tables_code_editor_info_modal_field_api_field_access()}
                </h3>
                <p className="text-muted-foreground mb-3">
                  {m.tables_code_editor_info_modal_use_api()}{' '}
                  <code className="bg-muted px-1 rounded">field</code>{' '}
                  {m.tables_code_editor_info_modal_read_change_form_fields()}
                </p>
                <div className="bg-muted p-3 rounded-md flex flex-col gap-2">
                  <p>
                    <code className="bg-background px-1 rounded">
                      field.get('slug')
                    </code>{' '}
                    {m.tables_code_editor_info_modal_gets_value_field()}
                  </p>
                  <p>
                    <code className="bg-background px-1 rounded">
                      field.set('slug', valor)
                    </code>{' '}
                    {m.tables_code_editor_info_modal_sets_value_field()}
                  </p>
                  <p>
                    <code className="bg-background px-1 rounded">
                      field.getAll()
                    </code>{' '}
                    {m.tables_code_editor_info_modal_gets_all_fields_object()}
                  </p>
                </div>
              </div>

              {table?.fields && table.fields.length > 0 && (
                <div>
                  <h3 className="font-semibold mb-2 text-base">
                    {m.tables_code_editor_info_modal_fields_table()}
                  </h3>
                  <p className="text-muted-foreground mb-3">
                    {m.tables_code_editor_info_modal_fields_available_use()}{' '}
                    <code className="bg-muted px-1 rounded">field.get()</code> e{' '}
                    <code className="bg-muted px-1 rounded">field.set()</code>.
                  </p>
                  <div className="bg-muted p-3 rounded-md">
                    <div className="grid gap-2">
                      {table.fields.map((f) => (
                        <div
                          key={f.slug}
                          className="flex items-center gap-2 text-sm"
                        >
                          <code className="bg-background px-2 py-1 rounded text-success font-mono">
                            field.get('{f.slug}')
                          </code>
                          <span className="text-muted-foreground">
                            {'->'} {f.name}
                          </span>
                          <Badge variant="outline">{f.type}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <h3 className="font-semibold mb-2 text-base">
                  {m.tables_code_editor_info_modal_usage_examples()}
                </h3>
                <div className="flex flex-col gap-3">
                  <div className="bg-muted p-3 rounded-md">
                    <p className="font-medium mb-1">
                      {m.tables_code_editor_info_modal_using_field_api()}
                    </p>
                    <pre className="bg-background p-2 rounded text-xs overflow-x-auto">
                      <code>{`// Ler valor
const titulo = field.get('titulo');

// Definir valor
field.set('status', 'aprovado');

// Ler todos
const todos = field.getAll();`}</code>
                    </pre>
                  </div>
                </div>
              </div>
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
