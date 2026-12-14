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

import { ConnectionStep } from './-connection-step'
import { ImportWizard, useWizard } from './-import-wizard'
import type { WizardStep } from './-import-wizard'
import { MappingStep } from './-mapping-step'
import { TablesStep } from './-tables-step'

/** Current step. A lookup instead of an `if` chain (rule 6). */
const STEP_COMPONENT: Record<WizardStep, () => React.JSX.Element> = {
  0: ConnectionStep,
  1: TablesStep,
  2: MappingStep,
}

function CurrentStep(): React.JSX.Element {
  const { step } = useWizard('CurrentStep')
  const Step = STEP_COMPONENT[step]
  return <Step />
}

/**
 * Import from Another Installation.
 *
 * Connects to a source LowCodeJS installation in **read-only** mode, reads
 * its tables and fields, lets you pair with the target and brings structure and
 * data. Nothing is deleted at the target: the mode is always `merge`, and reimporting does an
 * upsert by the `_source` key instead of duplicating.
 */
export default function InstallationImportTool(): React.JSX.Element {
  // The backend resolves the group closure and returns the capabilities in `/profile`;
  // the UI only mirrors what it already decided. It read from a session store, seeded
  // by `/authentication/accounts`, a response that does **not** carry
  // `capabilities`. The gate gave `false` for everyone, MASTER included, and the
  // whole tool answered `AccessDenied`.
  const { can } = usePlaneAccess()

  // The tool capability, the same as the routes (`installationImportGuards`).
  // `MANAGE_TOOLS` is only administering the extension registry.
  if (!can(AREA_CAPABILITY.USE_INSTALLATION_IMPORT)) return <AccessDenied />

  return (
    <ImportWizard>
      <PageShell>
        <PageShellHeader>
          <PageHeader>
            <PageHeaderTitle>
              {m.installation_import_import_another_installation()}
            </PageHeaderTitle>
          </PageHeader>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <p className="text-sm text-muted-foreground">
              {m.installation_import_source_read_without_ever_being()}
            </p>
            <ImportWizard.Steps />
          </div>
        </PageShellHeader>

        <PageShellContent className="p-4">
          <CurrentStep />
        </PageShellContent>
      </PageShell>
    </ImportWizard>
  )
}
