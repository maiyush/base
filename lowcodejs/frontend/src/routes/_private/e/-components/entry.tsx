import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ExtensionEntryPage } from '#/components/common/extension-slot'
import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { EXTENSION_TYPE } from '#/lib/entity'
import { findExtension } from '#/lib/extensions-registry'
import { m } from '#/paraglide/messages.js'

const route = getRouteApi('/_private/e/$package/$id/')

export function ModuleEntry(): React.JSX.Element {
  const { package: pkg, id } = route.useParams()
  const { data: extensions } = useSuspenseQuery(activeExtensionsQueryOptions())

  const extension = findExtension(extensions, pkg, id, EXTENSION_TYPE.MODULE)

  return (
    <ExtensionEntryPage
      pkg={pkg}
      id={id}
      kind="modules"
      extension={extension}
      loadingTitle={m.layout_entry_loading_module()}
    />
  )
}
