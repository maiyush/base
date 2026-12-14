import { GoogleDriveLogoIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useMenuDialog } from '#/hooks/use-menu-return-focus'
import { useTableCloneMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { useTableRowGoogleDriveInsertMutation } from '#/integrations/tanstack-query/mutations/row'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import { createDialogHandle } from '#/lib/dialog-handle'
import { GOOGLE_DRIVE_MAX_FILES } from '#/lib/entity'
import {
  GoogleDriveBrowser,
  GoogleDriveError,
  GoogleDriveTable,
} from '#/lib/google-drive'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { GoogleDriveFields } from '@lowcodejs/shared'

import { GoogleDriveMapping } from '../../$slug/-components/google-drive/google-drive-mapping'
import { tableOrderPayload } from '../../$slug/-use-table-field-management'

/** The id of the template that ships already mapped (`clone-table.constants.ts`). */
const GOOGLE_DRIVE_TEMPLATE_ID = 'GOOGLE_DRIVE_TEMPLATE'

const STEPS = [
  m.tables_google_drive_import_step_select,
  m.tables_google_drive_import_step_map,
  m.tables_google_drive_import_step_review,
] as const

/** What the template calls the field each metadata lands in (slide 3, "Campo da lista"). */
const TEMPLATE_FIELD_LABEL = {
  name: m.tables_google_drive_import_field_title,
  mimeType: m.tables_google_drive_import_field_format,
  owner: m.tables_google_drive_import_field_author,
  modifiedTime: m.tables_google_drive_import_field_updated_at,
  link: m.tables_google_drive_import_field_link,
  thumbnail: m.tables_google_drive_import_field_cover,
} as const satisfies Record<keyof GoogleDriveFields, () => string>

type Picked = {
  readonly token: string
  readonly fileIds: ReadonlyArray<string>
}

/**
 * The card of "Nova tabela" that opens the wizard: select files, choose what to import and
 * review. Hidden while the integration is off in the settings.
 */
/** `aria-current` of a wizard step: only the open one is the current. */
function stepState(index: number, step: number): 'step' | undefined {
  if (index !== step) return undefined
  return 'step'
}

export function GoogleDriveImportCard(): React.JSX.Element | null {
  const setting = useQuery(settingQueryOptions())
  const opener = useMenuDialog(createDialogHandle)
  const config = GoogleDriveBrowser.configOf(setting.data)

  if (!config) return null

  return (
    <React.Fragment>
      <button
        type="button"
        onClick={opener.open}
        data-testid="new-table-google-drive-card"
        className="flex items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:border-primary md:flex-col md:justify-center md:gap-4 md:rounded-2xl md:p-10 md:text-center md:hover:shadow-lg"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary md:size-14 md:rounded-full [&_svg]:size-5 md:[&_svg]:size-6">
          <GoogleDriveLogoIcon />
        </span>
        <span className="flex flex-col gap-1 md:items-center">
          <span className="font-medium md:text-lg md:font-semibold">
            {m.tables_google_drive_import_card_title()}
          </span>
          <span className="text-sm text-muted-foreground">
            {m.tables_google_drive_import_card_description()}
          </span>
        </span>
      </button>

      <Dialog handle={opener.handle}>
        <DialogContent
          finalFocus={opener.finalFocus}
          className="sm:max-w-2xl"
          data-testid="google-drive-import-dialog"
        >
          <GoogleDriveImportContent
            config={config}
            onDone={() => opener.handle.close()}
          />
        </DialogContent>
      </Dialog>
    </React.Fragment>
  )
}

function GoogleDriveImportContent({
  config,
  onDone,
}: {
  readonly config: NonNullable<ReturnType<typeof GoogleDriveBrowser.configOf>>
  readonly onDone: () => void
}): React.JSX.Element {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [step, setStep] = React.useState(0)
  const [picked, setPicked] = React.useState<Picked | null>(null)
  const [picking, setPicking] = React.useState(false)
  const [name, setName] = React.useState('')
  const [included, setIncluded] = React.useState<
    Record<keyof GoogleDriveFields, boolean>
  >({
    name: true,
    mimeType: true,
    owner: true,
    modifiedTime: true,
    link: true,
    thumbnail: true,
  })
  const [importing, setImporting] = React.useState(false)

  const clone = useTableCloneMutation()
  const update = useTableUpdateMutation()
  const insert = useTableRowGoogleDriveInsertMutation()

  async function pick(): Promise<void> {
    setPicking(true)
    try {
      const token = await GoogleDriveBrowser.requestToken(config)
      const fileIds = await GoogleDriveBrowser.pickFiles(
        config,
        token,
        getLocale(),
      )
      if (!fileIds || fileIds.length === 0) return
      if (fileIds.length > GOOGLE_DRIVE_MAX_FILES) {
        toast.error(
          m.tables_google_drive_too_many({ max: GOOGLE_DRIVE_MAX_FILES }),
        )
        return
      }
      setPicked({ token, fileIds })
    } catch (error) {
      if (error instanceof GoogleDriveError && error.reason === 'denied') {
        toast.error(m.tables_google_drive_denied())
      } else {
        toast.error(m.tables_google_drive_unavailable())
      }
    } finally {
      setPicking(false)
    }
  }

  /** The list is born from the template (already mapped), then loses what was unchecked. */
  async function runImport(): Promise<void> {
    if (!picked || importing) return

    setImporting(true)
    try {
      const created = await clone.mutateAsync({
        baseTableId: GOOGLE_DRIVE_TEMPLATE_ID,
        name: name.trim(),
      })
      const slug = created.slug

      const dropped = GoogleDriveMapping.ROWS.filter(
        (row) => !included[row.key],
      )
      if (dropped.length > 0) {
        const table = await queryClient.query(tableQueryOptions(slug))
        const mapping: GoogleDriveFields = {
          ...GoogleDriveTable.mappingOf(table),
        }
        for (const row of dropped) mapping[row.key] = null
        // The table PUT wants the whole table (name, methods…): the mapping alone was a 422.
        await update.mutateAsync({
          ...tableOrderPayload(table),
          googleDriveFields: mapping,
        })
      }

      const result = await insert.mutateAsync({
        slug,
        accessToken: picked.token,
        fileIds: [...picked.fileIds],
      })

      await queryClient.invalidateQueries({ queryKey: queryKeys.tables.all })
      if (result.failed.length === 0) {
        toast.success(
          m.tables_google_drive_inserted({ count: result.created.length }),
        )
      } else {
        toast.warning(
          m.tables_google_drive_inserted_partial({
            created: result.created.length,
            failed: result.failed.length,
          }),
        )
      }

      onDone()
      await router.navigate({ to: '/tables/$slug', params: { slug } })
    } catch (error) {
      handleApiError(error, { context: m.tables_google_drive_insert_error() })
    } finally {
      setImporting(false)
    }
  }

  const canNext = step !== 0 || picked !== null
  const canImport = picked !== null && name.trim().length > 0 && !importing

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{m.tables_google_drive_import_title()}</DialogTitle>
        <DialogDescription>
          {m.tables_google_drive_import_description()}
        </DialogDescription>
      </DialogHeader>

      <ol
        className="flex gap-4 border-b pb-2 text-sm"
        data-testid="google-drive-import-steps"
      >
        {STEPS.map((label, index) => (
          <li
            key={index}
            aria-current={stepState(index, step)}
            className={cn(
              index === step && 'font-semibold text-primary',
              index !== step && 'text-muted-foreground',
            )}
          >
            {index < step && '✓ '}
            {index + 1} {label()}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">
            {m.tables_google_drive_import_select_help({
              max: GOOGLE_DRIVE_MAX_FILES,
            })}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void pick()}
            disabled={picking}
            data-testid="google-drive-import-pick"
          >
            {picking && <Spinner data-icon="inline-start" />}
            {!picking && <GoogleDriveLogoIcon data-icon="inline-start" />}
            {m.tables_google_drive_import_pick()}
          </Button>
          {picked && (
            <p
              className="text-sm font-medium"
              data-testid="google-drive-import-picked"
            >
              {m.tables_google_drive_import_picked({
                count: picked.fileIds.length,
              })}
            </p>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {m.tables_google_drive_import_map_help()}
          </p>
          <div className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-x-4 gap-y-2 text-sm">
            <span />
            <span className="font-medium text-muted-foreground">
              {m.tables_google_drive_mapping_header_metadata()}
            </span>
            <span className="font-medium text-muted-foreground">
              {m.tables_google_drive_mapping_header_field()}
            </span>
            <span className="font-medium text-muted-foreground">
              {m.tables_google_drive_mapping_header_type()}
            </span>
            {GoogleDriveMapping.ROWS.map((row) => (
              <React.Fragment key={row.key}>
                <Checkbox
                  checked={included[row.key]}
                  // The title is what makes a row: it always comes along.
                  disabled={row.key === 'name'}
                  onCheckedChange={(checked) =>
                    setIncluded((current) => ({
                      ...current,
                      [row.key]: checked,
                    }))
                  }
                  aria-label={row.label()}
                  data-testid={`google-drive-import-include-${row.key}`}
                />
                <span>{row.label()}</span>
                <span>{TEMPLATE_FIELD_LABEL[row.key]()}</span>
                <span className="text-muted-foreground">{row.typeLabel()}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="google-drive-import-name">
              {m.tables_google_drive_import_name_label()}
            </FieldLabel>
            <Input
              id="google-drive-import-name"
              value={name}
              maxLength={40}
              placeholder={m.tables_google_drive_import_name_placeholder()}
              onChange={(event) => setName(event.target.value)}
              data-testid="google-drive-import-name"
            />
          </Field>
          <p className="text-sm text-muted-foreground">
            {m.tables_google_drive_import_review({
              files: picked?.fileIds.length ?? 0,
              fields: Object.values(included).filter(Boolean).length,
            })}
          </p>
        </div>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          {m.common_cancel()}
        </DialogClose>
        {step > 0 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep(step - 1)}
            disabled={importing}
          >
            {m.tables_google_drive_import_back()}
          </Button>
        )}
        {step < STEPS.length - 1 && (
          <Button
            type="button"
            onClick={() => setStep(step + 1)}
            disabled={!canNext}
            data-testid="google-drive-import-next"
          >
            {m.tables_google_drive_import_next()}
          </Button>
        )}
        {step === STEPS.length - 1 && (
          <Button
            type="button"
            onClick={() => void runImport()}
            disabled={!canImport}
            data-testid="google-drive-import-submit"
          >
            {importing && <Spinner data-icon="inline-start" />}
            {m.tables_google_drive_import_submit()}
          </Button>
        )}
      </DialogFooter>
    </React.Fragment>
  )
}
