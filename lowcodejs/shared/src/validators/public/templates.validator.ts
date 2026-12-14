import { z } from '../../validator.js'

/** `:id` of a template: the folder name under `templates/`. */
function templateParams() {
  return {
    id: z
      .string()
      .trim()
      .max(64)
      .regex(/^[a-z0-9][a-z0-9_-]*$/),
  }
}

/** `:file` of a font: a bare file name, never a path. */
function templateFileParams() {
  return {
    ...templateParams(),
    file: z
      .string()
      .trim()
      .max(255)
      .regex(/^[\w][\w.-]*$/),
  }
}

export const PublicTemplateStylesheetValidator = z.object({
  params: z.object(templateParams()),
  // `v` only busts the cache; the answer does not depend on it.
  query: z.object({ v: z.string().trim().max(64).optional() }),
})

export const PublicTemplateFontValidator = z.object({
  params: z.object(templateFileParams()),
})

export const PublicTemplatePreviewValidator = z.object({
  params: z.object(templateParams()),
})

export type PublicTemplateStylesheetPayload = z.infer<
  typeof PublicTemplateStylesheetValidator
>
export type PublicTemplateFontPayload = z.infer<
  typeof PublicTemplateFontValidator
>
export type PublicTemplatePreviewPayload = z.infer<
  typeof PublicTemplatePreviewValidator
>
