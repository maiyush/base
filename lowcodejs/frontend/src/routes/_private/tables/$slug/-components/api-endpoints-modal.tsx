import { CopyIcon, InfoIcon } from '@phosphor-icons/react'
import type * as React from 'react'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '#/components/ui/item'
import { Env } from '#/env'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import type { DialogHandle } from '#/lib/dialog-handle'
import { copyText } from '#/lib/share'
import { HTTP_METHOD_BADGE } from '#/lib/status-badge'
import { WORKSPACE_HEADER } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

type ApiEndpoint = {
  readonly method: string
  readonly path: string
  readonly description: string
  readonly params?: string
}

type ApiEndpointsModalProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly tableSlug: string }
>

export function ApiEndpointsModal({
  opener,
  tableSlug,
}: ApiEndpointsModalProps): React.JSX.Element {
  // `window` does not exist on SSR. `Env` resolves the public API address
  // (runtime, build, default) and is the only place in the app that reads the environment.
  const baseUrl = Env.API_URL
  // Without the workspace header the API answers in the installation plan, and
  // `GET /tables/:slug` gives 404 TABLE_NOT_FOUND: the integrator followed this screen
  // and failed.
  const workspaceSlug = useWorkspaceSlug()

  const endpoints: ReadonlyArray<ApiEndpoint> = [
    {
      method: 'GET',
      path: `/tables/${tableSlug}`,
      description: m.tables_api_endpoint_get_table(),
    },
    {
      method: 'GET',
      path: `/tables/${tableSlug}/rows/paginated`,
      description: m.tables_api_endpoint_list_rows(),
      params: '?page=1&perPage=50&search=termo',
    },
    {
      method: 'GET',
      path: `/tables/${tableSlug}/rows/:id`,
      description: m.tables_api_endpoint_get_row(),
    },
    {
      method: 'POST',
      path: `/tables/${tableSlug}/rows`,
      description: m.tables_api_endpoint_create_row(),
    },
    {
      method: 'PUT',
      path: `/tables/${tableSlug}/rows/:id`,
      description: m.tables_api_endpoint_update_row(),
    },
    {
      method: 'DELETE',
      path: `/tables/${tableSlug}/rows/:id`,
      description: m.tables_api_endpoint_delete_row(),
    },
    {
      method: 'PATCH',
      path: `/tables/${tableSlug}/rows/:id/archive`,
      description: m.tables_api_endpoint_trash_row(),
    },
    {
      method: 'PATCH',
      path: `/tables/${tableSlug}/rows/:id/unarchive`,
      description: m.tables_api_endpoint_restore_row(),
    },
  ]

  const copyEndpoint = (endpoint: ApiEndpoint): void => {
    const fullUrl = `${baseUrl}${endpoint.path}${endpoint.params || ''}`
    void copyText(fullUrl, {
      title: m.tables_api_endpoint_copied(),
      description: m.tables_api_endpoint_copied_description(),
    })
  }

  return (
    <Dialog handle={opener.handle}>
      <DialogContent
        finalFocus={opener.finalFocus}
        className="w-full sm:max-w-dialog-wide max-h-dialog overflow-y-auto"
        data-testid="api-endpoints-modal"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <InfoIcon className="size-5" />
            {m.tables_api_endpoints_modal_api_endpoints({ tableSlug })}
          </DialogTitle>
          <DialogDescription>
            {m.tables_api_endpoints_modal_endpoints_available_integrating_table_all(
              { tableSlug },
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="text-sm text-muted-foreground">
            <strong>{m.tables_api_endpoints_modal_base_url()}</strong> {baseUrl}
          </div>

          <ItemGroup className="gap-3">
            {endpoints.map((endpoint, index) => (
              <Item
                key={index}
                role="listitem"
                variant="outline"
                className="hover:bg-muted/50"
              >
                <ItemContent className="min-w-0">
                  <ItemTitle className="gap-3">
                    <Badge
                      variant={
                        HTTP_METHOD_BADGE[endpoint.method] ?? 'secondary'
                      }
                    >
                      {endpoint.method}
                    </Badge>
                    <code className="text-sm font-mono font-normal bg-muted px-2 py-1 rounded">
                      {endpoint.path}
                    </code>
                  </ItemTitle>
                  <ItemDescription>{endpoint.description}</ItemDescription>
                  {endpoint.params && (
                    <div className="mt-1">
                      <span className="text-xs text-muted-foreground">
                        {m.tables_api_endpoints_modal_example_parameters()}
                      </span>
                      <code className="block text-xs font-mono bg-muted px-2 py-1 rounded mt-1">
                        {endpoint.params}
                      </code>
                    </div>
                  )}
                </ItemContent>
                <ItemActions className="self-start">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => copyEndpoint(endpoint)}
                    title={m.tables_api_endpoints_modal_copy_full_url_2()}
                    aria-label={m.tables_api_endpoints_modal_copy_full_url({
                      method: endpoint.method,
                      path: endpoint.path,
                    })}
                  >
                    <CopyIcon />
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>

          <Alert className="mt-6">
            <AlertTitle>
              {m.tables_api_endpoints_modal_authentication_headers()}
            </AlertTitle>
            <AlertDescription>
              <ul className="list-disc flex flex-col gap-1 pl-4">
                <li>
                  {m.tables_api_endpoints_modal_session_cookie()}{' '}
                  <code>accessToken</code>
                  {m.tables_api_endpoints_modal_obtained()}{' '}
                  <code>POST /authentication/sign-in</code>.
                </li>
                {workspaceSlug && (
                  <li>
                    {m.tables_api_endpoints_modal_environment()}{' '}
                    <code>
                      {WORKSPACE_HEADER}: {workspaceSlug}
                    </code>
                    {m.tables_api_endpoints_modal_without_api_looks_table_outside()}
                  </li>
                )}
                <li>
                  {m.tables_api_endpoints_modal_json_body()}{' '}
                  <code>Content-Type: application/json</code>{' '}
                  {m.tables_api_endpoints_modal_post_put_patch_requests()}
                </li>
              </ul>
            </AlertDescription>
          </Alert>

          <Alert>
            <AlertTitle>
              {m.tables_api_endpoints_modal_full_documentation()}
            </AlertTitle>
            <AlertDescription>
              <p>
                {m.tables_api_endpoints_modal_full_interactive_documentation_go()}
                <a
                  href={`${baseUrl}/documentation`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline ml-1"
                >
                  {baseUrl}/documentation
                </a>
              </p>
            </AlertDescription>
          </Alert>
        </div>
      </DialogContent>
    </Dialog>
  )
}
