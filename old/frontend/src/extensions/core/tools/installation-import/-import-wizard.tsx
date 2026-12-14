import { CheckIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Separator } from '#/components/ui/separator'
import { useRequiredContext } from '#/hooks/use-required-context'
import type {
  ImportConnectionView,
  MigrationPlanView,
} from '#/lib/installation-import'
import { toggleItem } from '#/lib/selection'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

/**
 * Root of the import wizard.
 *
 * The state lives in an internal Context and the subcomponents read from it. That is what
 * avoids passing connection, table selection and plan down three levels of props
 * just to reach the mapping row, which is the one that really needs them.
 */

export type WizardStep = 0 | 1 | 2

type WizardState = {
  step: WizardStep
  connection: ImportConnectionView | null
  /** Slugs of the source tables chosen in step 2. */
  selected: Array<string>
  /** Source slug mapped to the target table id, or `null` to create. */
  targets: Record<string, string | null>
  plan: MigrationPlanView | null
}

type WizardContextValue = Merge<
  WizardState,
  {
    goTo: (step: WizardStep) => void
    setConnection: (connection: ImportConnectionView | null) => void
    toggleTable: (slug: string) => void
    setTarget: (slug: string, targetTableId: string | null) => void
    setPlan: (plan: MigrationPlanView | null) => void
  }
>

const WizardContext = React.createContext<WizardContextValue | null>(null)

/**
 * The wizard shared state, for whoever is inside it. `consumer`
 * goes into the message so the error says **which** subcomponent was left outside the
 * provider.
 */
export function useWizard(consumer: string): WizardContextValue {
  return useRequiredContext(WizardContext, consumer, 'ImportWizard')
}

/**
 * Steps with an already typed index. Without this the `map` `index` comes out as `number`
 * and `goTo` would require a cast; fixing the type at the source is rule 3.
 */
const STEPS: Array<{ step: WizardStep; readonly label: string }> = [
  {
    step: 0,
    get label(): string {
      return m.installation_step_connection()
    },
  },
  {
    step: 1,
    get label(): string {
      return m.installation_step_tables()
    },
  },
  {
    step: 2,
    get label(): string {
      return m.installation_step_mapping()
    },
  },
]

function ImportWizardRoot({
  children,
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const [step, setStep] = React.useState<WizardStep>(0)
  const [connection, setConnectionState] =
    React.useState<ImportConnectionView | null>(null)
  const [selected, setSelected] = React.useState<Array<string>>([])
  const [targets, setTargets] = React.useState<Record<string, string | null>>(
    {},
  )
  const [plan, setPlan] = React.useState<MigrationPlanView | null>(null)

  /** Changing the connection invalidates everything that depended on it. */
  const setConnection = (next: ImportConnectionView | null): void => {
    setConnectionState(next)
    setSelected([])
    setTargets({})
    setPlan(null)
  }

  // Touching the selection or the target discards the plan, like changing the
  // connection: the plan was built for the previous selection, and going back to step 3
  // through the step indicator showed (and imported) the previous tables.
  const toggleTable = (slug: string): void => {
    setPlan(null)
    setSelected((current) => toggleItem(current, slug))
  }

  const setTarget = (slug: string, targetTableId: string | null): void => {
    setPlan(null)
    setTargets((current) => ({ ...current, [slug]: targetTableId }))
  }

  const value: WizardContextValue = {
    step,
    connection,
    selected,
    targets,
    plan,
    goTo: setStep,
    setConnection,
    toggleTable,
    setTarget,
    setPlan,
  }

  return (
    <WizardContext.Provider value={value}>{children}</WizardContext.Provider>
  )
}

function ImportWizardSteps(): React.JSX.Element {
  const { step, goTo, connection, selected } = useWizard('ImportWizardSteps')

  /** A step is only reachable when the previous one was resolved. */
  const reachable = (index: number): boolean => {
    if (index === 0) return true
    if (index === 1) return Boolean(connection)
    return Boolean(connection) && selected.length > 0
  }

  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map(({ step: index, label }) => {
        const done = index < step
        const active = index === step
        const enabled = reachable(index)

        return (
          <li
            key={label}
            className="flex items-center gap-2"
          >
            <Button
              type="button"
              variant="ghost"
              disabled={!enabled}
              aria-current={(active && 'step') || undefined}
              data-done={done}
              onClick={() => goTo(index)}
              className="group/step h-auto gap-2 rounded-md px-2 py-1 font-normal"
            >
              <span className="flex size-6 items-center justify-center rounded-full border text-xs group-data-[done=true]/step:border-primary group-data-[done=true]/step:text-primary group-aria-[current=step]/step:border-primary group-aria-[current=step]/step:bg-primary group-aria-[current=step]/step:text-primary-foreground">
                {done && <CheckIcon />}
                {!done && index + 1}
              </span>
              <span className="group-aria-[current=step]/step:font-medium max-sm:hidden max-sm:group-aria-[current=step]/step:inline">
                {label}
              </span>
            </Button>

            {index < STEPS.length - 1 && (
              <Separator className="data-[orientation=horizontal]:w-4 sm:data-[orientation=horizontal]:w-8" />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export const ImportWizard = Object.assign(ImportWizardRoot, {
  Steps: ImportWizardSteps,
})
