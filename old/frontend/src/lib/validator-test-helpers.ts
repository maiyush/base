import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { z } from '@lowcodejs/shared'

/**
 * Support for the validator suites (`validator.behavior.test.ts`,
 * `validator.test.ts` and `validator.security.test.ts`), for tests only.
 */
export type ValidatorUnderTest = z.ZodType

/**
 * The modules that declare a form schema: the screen extension of a
 * `@lowcodejs/shared` validator, next to the form that uses it
 * (`_standards/frontend.md` §4). A form module that gains a schema enters here.
 */
export const formModules = import.meta.glob<Record<string, unknown>>(
  [
    '../routes/_authentication/-components/{sign-up,validate-code,reset-password}.tsx',
    '../routes/_private/profile/-components/profile-fields.tsx',
    '../routes/_private/users/-components/form-fields.tsx',
    '../routes/_private/menus/-components/form-fields.tsx',
    '../routes/_private/settings/-components/settings-constants.ts',
    '../routes/_private/user-metadata-groups/-components/field-form.ts',
    '../routes/_private/workspaces/-components/update-dialog.tsx',
    '../routes/_private/tables/-components/form-fields.tsx',
    '../routes/_private/tables/-components/file-import/file-import-values.ts',
    '../routes/_private/tables/$slug/-components/{detail-fields,methods-form}.tsx',
    '../routes/_private/tables/$slug/-components/forum/forum-channel-dialog.tsx',
    '../routes/_private/tables/$slug/-components/kanban/kanban-add-list-dialog.tsx',
    '../routes/_private/tables/$slug/-components/document/document-sidebar-add-dialog.tsx',
    '../routes/_private/tables/$slug/-components/files/files-folder-dialogs.tsx',
    '../routes/_private/tables/$slug/-components/file-batch/file-batch-values.ts',
    '../routes/_private/extensions/-components/row-access/row-access-config-sheet.tsx',
    '../extensions/apps/modules/passwords/{channel,entry}-dialog.tsx',
    '../extensions/core/tools/clone-table/index.tsx',
    '../extensions/core/tools/doc-transcription/-document-type-form.tsx',
    '../extensions/core/tools/installation-import/-connection-step.tsx',
    '../components/common/rich-editor/image-dialog-fields.tsx',
    './field-form-defaults.ts',
  ],
  { eager: true },
)

/** The form schemas those modules export, by name. */
export const formValidators: Record<string, ValidatorUnderTest> =
  Object.fromEntries(
    Object.values(formModules).flatMap((module) =>
      Object.entries(module).filter(
        (entry): entry is [string, ValidatorUnderTest] =>
          entry[1] instanceof z.ZodType,
      ),
    ),
  )

/** The fields that failed, so the assertion does not depend on order. */
export function fieldsWithErrors(
  validator: ValidatorUnderTest,
  payload: unknown,
): Array<string> {
  const result = validator.safeParse(payload)
  if (result.success) return []
  return [
    ...new Set(
      (FormSchema.issues(result.error) ?? []).map((issue) => issue.field),
    ),
  ]
}
