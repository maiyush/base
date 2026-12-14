import { ArrowsDownUpIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { AREA_CAPABILITY } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { ExportTableSection } from './export-section'
import { ImportCsvSection } from './import-csv-section'
import { ImportTableSection } from './import-section'

export default function TablesImportExportTool(): React.JSX.Element {
  // The `/tools/:package/:id` route opens with `MANAGE_TOOLS`, which now means
  // only "administer the extension registry". Without this gate the screen mounted
  // fully and every action came back 403 from the API; exporting the whole table and creating
  // a table from a package started requiring their own capability.
  const { can } = usePlaneAccess()

  if (!can(AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT)) return <AccessDenied />

  return (
    <PageShell data-testid="tool-tables-import-export">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.import_export_tables_import_export_import_export_table()}
          </PageHeaderTitle>
        </PageHeader>

        <ArrowsDownUpIcon className="size-5 text-muted-foreground" />
      </PageShellHeader>

      <PageShellContent className="gap-4 p-4">
        <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
          <ExportTableSection />
          <ImportTableSection />
        </div>
        <ImportCsvSection />
      </PageShellContent>
    </PageShell>
  )
}
