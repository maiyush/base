import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ExtensionEntryPage } from '#/components/common/extension-slot'
import { extensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { EXTENSION_TYPE } from '#/lib/entity'
import { findExtension } from '#/lib/extensions-registry'
import { m } from '#/paraglide/messages.js'

const route = getRouteApi('/_private/tools/$package/$id/')

export function ToolEntry(): React.JSX.Element {
  const { package: pkg, id } = route.useParams()
  const { data: extensions } = useSuspenseQuery(extensionsQueryOptions())

  const extension = findExtension(extensions, pkg, id, EXTENSION_TYPE.TOOL)

  return (
    <ExtensionEntryPage
      pkg={pkg}
      id={id}
      kind="tools"
      extension={extension}
      loadingTitle={m.tools_entry_loading_tool()}
    />
  )
}
