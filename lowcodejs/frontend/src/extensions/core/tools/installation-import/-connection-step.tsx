import { DatabaseIcon, PlugIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'
import type { Control } from 'react-hook-form'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useImportConnectionCreateMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { importConnectionsQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import { errorId } from '#/lib/form-a11y'
import { guardSubmit } from '#/lib/form-errors'
import type {
  ImportConnectionView,
  SourceCapabilities,
} from '#/lib/installation-import'
import { screenMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { InstallationImportSchemas, requiredText, z } from '@lowcodejs/shared'

import { useWizard } from './-import-wizard'

/** Label of what the source installation already migrated, for the UI to explain. */
const CAPABILITY_LABEL: Record<keyof SourceCapabilities, () => string> = {
  hasWorkspaces: m.layout_menu_workspaces,
  hasSeparateDataDatabase: m.installation_capability_separate_data_database,
  hasNewPermissions: m.installation_capability_new_permissions,
  hasRelationshipDefinitions:
    m.installation_capability_relationship_definitions,
  migrationMarkers: m.installation_capability_migrations,
}

function CapabilityBadges({
  capabilities,
}: {
  capabilities: SourceCapabilities | null
}): React.JSX.Element {
  if (!capabilities)
    return (
      <span className="text-muted-foreground">{m.common_not_provided()}</span>
    )

  const flags: Array<[keyof SourceCapabilities, boolean]> = [
    ['hasWorkspaces', capabilities.hasWorkspaces],
    ['hasSeparateDataDatabase', capabilities.hasSeparateDataDatabase],
    ['hasNewPermissions', capabilities.hasNewPermissions],
    ['hasRelationshipDefinitions', capabilities.hasRelationshipDefinitions],
  ]

  return (
    <div className="flex flex-wrap gap-1">
      {flags.map(([key, enabled]) => (
        <Badge
          key={key}
          variant={(enabled && 'secondary') || 'outline'}
          data-enabled={enabled}
          className="data-[enabled=false]:text-muted-foreground"
        >
          {CAPABILITY_LABEL[key]()}
        </Badge>
      ))}
      <Badge variant="outline">
        {m.installation_import_connection_step_migrations({
          count: capabilities.migrationMarkers.length,
        })}
      </Badge>
    </div>
  )
}

const connectionBody = InstallationImportSchemas.connectionCreateBody()

/**
 * The connection form; the body is `InstallationImportConnectionCreateValidator`.
 * The URL goes without the MongoDB pattern here: the server checks it with the
 * shared validator and answers 400 on the `url` field, which lands under the
 * field (`applyHTTPErrorToForm`). A well formed string that does not connect is
 * what becomes the "source is down" toast. The blank data database is absence.
 */
export const ConnectionCreateValidator = z.object({
  name: connectionBody.name,
  url: requiredText(2048),
  systemDatabase: connectionBody.systemDatabase,
  dataDatabase: FormSchema.blankAsNull(connectionBody.dataDatabase),
})

type ConnectionValues = Infer<typeof ConnectionCreateValidator>

const CONNECTION_DEFAULTS: ConnectionValues = {
  name: '',
  url: '',
  systemDatabase: '',
  dataDatabase: '',
}

/** The text the screen already said, field by field. */
const CONNECTION_MESSAGES = screenMessages({
  'name.required': m.installation_import_validation_name_required,
  'url.required': m.installation_import_validation_url_required,
  'systemDatabase.required':
    m.installation_import_validation_system_database_required,
})

/** A connection field: label, input and the error below. */
function ConnectionInput({
  control,
  name,
  id,
  label,
  placeholder,
  description,
  required = false,
}: {
  readonly control: Control<ConnectionValues>
  readonly name: keyof ConnectionValues
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly description?: string
  readonly required?: boolean
}): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <ConnectionControl
        id={id}
        label={label}
        placeholder={placeholder}
        description={description}
        required={required}
      />
    </AppField>
  )
}

/** The input of a connection field, bound to the surrounding `AppField`. */
function ConnectionControl({
  id,
  label,
  placeholder,
  description,
  required,
}: {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly description?: string
  readonly required: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string | null>(
    'ConnectionControl',
  )
  const descriptionId = `${id}-description`
  const { ref: inputRef } = field
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={id}>
        {label}
        {required && <FieldRequiredMark />}
        {!required && (
          <React.Fragment>
            {' '}
            <span className="text-muted-foreground">
              {m.installation_import_connection_step_optional()}
            </span>
          </React.Fragment>
        )}
      </FieldLabel>
      <Input
        ref={inputRef}
        name={field.name}
        onBlur={field.onBlur}
        onChange={(event) => field.onChange(event.target.value)}
        value={field.value ?? ''}
        id={id}
        placeholder={placeholder}
        aria-required={required || undefined}
        aria-invalid={isInvalid}
        // Description and error together, so `invalidProps` alone (error
        // only) would drop the description.
        aria-describedby={
          [description && descriptionId, isInvalid && errorId(id)]
            .filter(Boolean)
            .join(' ') || undefined
        }
      />
      {description && (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      )}
      {isInvalid && (
        <FieldError
          id={errorId(id)}
          errors={errors}
        />
      )}
    </Field>
  )
}

/**
 * Step 1: Connection.
 *
 * The connection is always read-only: the backend opens the source with a
 * surface that has no write verb. The URL is sent once and never
 * comes back in a response, so the list shows only name and databases.
 */
export function ConnectionStep(): React.JSX.Element {
  const { connection, setConnection, goTo } = useWizard('ConnectionStep')

  // Validation in the app pattern: message below the field, and not the
  // browser's native bubble.
  const { form, isPending, onSubmit } = useMutationForm({
    validator: ConnectionCreateValidator,
    messages: CONNECTION_MESSAGES,
    defaults: CONNECTION_DEFAULTS,
    fields: ['name', 'url', 'systemDatabase', 'dataDatabase'],
    mutation: useImportConnectionCreateMutation,
    error: m.installation_connection_error(),
    retry: false,
    payload: (values: ConnectionValues) => ({
      name: values.name,
      url: values.url,
      systemDatabase: values.systemDatabase,
      dataDatabase: values.dataDatabase ?? null,
    }),
    async onSuccess(created, _values, { client }) {
      toast.success(
        m.installation_import_connection_step_connection_validated_saved(),
      )
      setConnection(created)
      await invalidateResources(client, [['installationImportConnections']])
      goTo(1)
    },
  })

  const connections = useQuery(importConnectionsQueryOptions())

  const choose = (entry: ImportConnectionView): void => {
    setConnection(entry)
    goTo(1)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PlugIcon className="size-4" />
            {m.installation_import_connection_step_new_source_connection()}
          </CardTitle>
          <CardDescription>
            {m.installation_import_connection_step_source_installation_accessed()}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={guardSubmit(onSubmit)}
            noValidate
          >
            <FieldGroup className="gap-4">
              <ConnectionInput
                control={form.control}
                name="name"
                id="import-name"
                label={m.common_name()}
                placeholder={m.installation_import_connection_step_old_installation_customer_x()}
                required
              />

              <ConnectionInput
                control={form.control}
                name="url"
                id="import-url"
                label={m.installation_import_connection_step_connection_string()}
                placeholder="mongodb://usuario:senha@host:27017/?authSource=admin"
                required
              />

              <ConnectionInput
                control={form.control}
                name="systemDatabase"
                id="import-system-db"
                label={m.installation_import_connection_step_system_database()}
                placeholder="lowcodejs"
                required
              />

              <ConnectionInput
                control={form.control}
                name="dataDatabase"
                id="import-data-db"
                label={m.installation_import_connection_step_dynamic_data_database()}
                placeholder="lowcodejs_data"
                description={m.installation_import_connection_step_leave_blank_if_installation_old()}
              />

              <Button
                type="submit"
                disabled={isPending}
              >
                {isPending && <Spinner data-icon="inline-start" />}
                {m.installation_import_connection_step_test_save()}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DatabaseIcon className="size-4" />
            {m.installation_import_connection_step_saved_connections()}
          </CardTitle>
          <CardDescription>
            {m.installation_import_connection_step_connections_apply_whole()}
          </CardDescription>
        </CardHeader>

        <CardContent className="grid gap-2">
          {connections.isLoading && (
            <React.Fragment>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </React.Fragment>
          )}

          {connections.data?.length === 0 && (
            <Empty className="p-4">
              <EmptyHeader>
                <EmptyDescription>
                  {m.installation_import_connection_step_no_saved_connection_yet_test()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}

          {connections.data?.map((entry) => (
            <Button
              key={entry._id}
              type="button"
              variant="outline"
              aria-pressed={connection?._id === entry._id}
              onClick={() => choose(entry)}
              className="h-auto flex-col items-stretch gap-0 p-3 text-left font-normal whitespace-normal aria-pressed:border-primary aria-pressed:bg-muted"
            >
              <div className="font-medium">{entry.name}</div>
              <div className="text-xs text-muted-foreground">
                {entry.systemDatabase}
                {entry.dataDatabase && ` · ${entry.dataDatabase}`}
              </div>
              <div className="mt-2">
                <CapabilityBadges capabilities={entry.capabilities} />
              </div>
            </Button>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
