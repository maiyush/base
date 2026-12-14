import { WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Field, FieldDescription } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { slugify } from '#/lib/field-slug'
import { m } from '#/paraglide/messages.js'

type ImportConflictsAlertProps = {
  conflicts: { tables: Array<string>; menus: Array<string> }
  conflictingMenuSlugs: Array<string>
  menuNames: Record<string, string>
  originalMenuNameOf: (originalSlug: string) => string
  isPending: boolean
  onMenuNameChange: (originalSlug: string, value: string) => void
}

export function ImportConflictsAlert({
  conflicts,
  conflictingMenuSlugs,
  menuNames,
  originalMenuNameOf,
  isPending,
  onMenuNameChange,
}: ImportConflictsAlertProps): React.JSX.Element {
  return (
    <Alert variant="destructive">
      <WarningCircleIcon />
      <AlertTitle>
        {m.import_export_import_section_slug_conflicts_nothing_imported()}
      </AlertTitle>
      {(conflicts.tables.length > 0 || conflictingMenuSlugs.length > 0) && (
        <AlertDescription>
          {conflicts.tables.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {m.import_export_import_section_rename_highlighted_table_s_above()}
            </p>
          )}
          {conflictingMenuSlugs.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {m.import_export_import_section_menu_items_already_exist_adjust()}
            </p>
          )}
        </AlertDescription>
      )}

      {conflictingMenuSlugs.length > 0 && (
        <ul className="col-start-2 mt-2 flex flex-col gap-3">
          {conflictingMenuSlugs.map((slug) => {
            const value = menuNames[slug] ?? originalMenuNameOf(slug)
            const previewSlug = slugify(value) || slug
            return (
              <li key={slug}>
                <Field
                  data-invalid
                  className="gap-1"
                >
                  <Input
                    aria-label={m.import_export_import_section_name_menu({
                      value: originalMenuNameOf(slug) || slug,
                    })}
                    value={value}
                    onChange={(e) => onMenuNameChange(slug, e.target.value)}
                    placeholder={m.import_export_import_section_menu_item_name()}
                    maxLength={120}
                    disabled={isPending}
                    className="h-8"
                  />
                  <FieldDescription className="font-mono text-xs">
                    {m.import_export_import_section_original_slug({
                      previewSlug,
                      slug,
                    })}
                  </FieldDescription>
                </Field>
              </li>
            )
          })}
        </ul>
      )}
    </Alert>
  )
}
