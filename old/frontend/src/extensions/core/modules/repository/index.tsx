import {
  MagnifyingGlassIcon,
  StorefrontIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { repositoryAppsQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import { detached } from '#/lib/detached'
import { AREA_CAPABILITY } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { AppCard } from './app-card'
import { catalogErrorMessage, categoriesOf } from './apps'

/** The Select value for "no category filter". */
const ALL_CATEGORIES = '__todas__'

export default function RepositoryModule(): React.JSX.Element {
  // From `/profile`, which is the source: the session is a query, seeded by
  // `/authentication/accounts`, which does not return `capabilities`, so the gate
  // denied installing for everyone.
  //
  // Installing imports the package: the import route capability applies, the same
  // one the backend requires on `/e/core/repository/install`.
  const { can } = usePlaneAccess()
  const canInstall = can(AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT)

  const catalog = useQuery(repositoryAppsQueryOptions())

  const [searchTerm, setSearchTerm] = React.useState('')
  const [category, setCategory] = React.useState<string | null>(null)
  // An app with methods code does not install through the repository (security): it stays
  // out of the list by default, and whoever wants to see them turns the filter on.
  const [showUnavailable, setShowUnavailable] = React.useState(false)

  const data = catalog.data ?? []
  const categories = categoriesOf(data)
  const unavailableCount = data.filter((app) => !app.installable).length
  const categoryItems = [
    { value: ALL_CATEGORIES, label: m.repository_all_categories() },
    ...categories.map((item) => ({ value: item, label: item })),
  ]

  const query = searchTerm.trim().toLowerCase()
  const apps = data.filter((app) => {
    if (!showUnavailable && !app.installable) return false
    if (category && app.category !== category) return false
    if (!query) return true
    return `${app.name} ${app.description}`.toLowerCase().includes(query)
  })

  return (
    <PageShell data-testid="module-repository">
      <PageShellHeader>
        {/* The description goes below the title, as on the other screens: as a
            direct sibling of the header it was pushed to the right. */}
        <div className="flex min-w-0 flex-col gap-0.5">
          <PageHeader>
            <PageHeaderTitle>{m.repository_apps_repository()}</PageHeaderTitle>
          </PageHeader>
          <p className="text-sm text-muted-foreground">
            {m.repository_ready_made_applications_installing_creates()}
          </p>
        </div>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {catalog.isPending && (
          <div className="flex items-center justify-center py-16">
            <Spinner />
          </div>
        )}

        {catalog.isError && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <WarningCircleIcon />
              </EmptyMedia>
              <EmptyTitle>{m.repository_catalog_unavailable()}</EmptyTitle>
              <EmptyDescription>
                {catalogErrorMessage(catalog.error)}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                variant="outline"
                onClick={detached(() => catalog.refetch())}
              >
                {m.repository_try_again()}
              </Button>
            </EmptyContent>
          </Empty>
        )}

        {catalog.isSuccess && (
          <React.Fragment>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <InputGroup className="w-full sm:max-w-xs">
                <InputGroupInput
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  type="search"
                  aria-label={m.repository_search_app()}
                  placeholder={m.repository_search_app()}
                />
                <InputGroupAddon>
                  <MagnifyingGlassIcon aria-hidden />
                </InputGroupAddon>
              </InputGroup>

              {unavailableCount > 0 && (
                <Field
                  orientation="horizontal"
                  className="w-auto gap-2"
                >
                  <Switch
                    id="repository-show-unavailable"
                    checked={showUnavailable}
                    onCheckedChange={setShowUnavailable}
                  />
                  <FieldLabel htmlFor="repository-show-unavailable">
                    {m.repository_show_unavailable({ unavailableCount })}
                  </FieldLabel>
                </Field>
              )}

              {/* A Select, and not a row of buttons: with ~20 categories the
                  row wrapped into four or five lines and pushed the
                  grid below the fold. */}
              <Select
                items={categoryItems}
                value={category ?? ALL_CATEGORIES}
                onValueChange={(value) => {
                  if (!value || value === ALL_CATEGORIES) {
                    setCategory(null)
                    return
                  }
                  setCategory(value)
                }}
              >
                <SelectTrigger
                  aria-label={m.repository_category()}
                  className="w-full sm:w-56"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent />
              </Select>
            </div>

            {apps.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {apps.map((app) => (
                  <AppCard
                    key={app.id}
                    app={app}
                    canInstall={canInstall}
                  />
                ))}
              </div>
            )}

            {apps.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <StorefrontIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.repository_no_app_found()}</EmptyTitle>
                  <EmptyDescription>
                    {data.length === 0 &&
                      m.repository_configured_repository_has_not_published()}
                    {data.length > 0 &&
                      m.repository_adjust_search_choose_another_category()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </React.Fragment>
        )}
      </PageShellContent>
    </PageShell>
  )
}
