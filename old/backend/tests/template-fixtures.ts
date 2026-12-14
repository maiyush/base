import type { TemplateEntry } from '#services/template/template.contract'
import { TemplateFake } from '#services/template/template.fake'

/** A template that is "on disk" for the use-case unit specs. */
export const TEMPLATE_ENTRY: TemplateEntry = {
  manifest: {
    id: 'acme',
    name: 'Acme',
    version: '1.0.0',
    author: 'Acme',
    description: null,
    preview: 'preview.webp',
    fonts: [],
    supports: { darkMode: true },
    customizable: ['primary'],
  },
  stylesheet: ':root[data-template="acme"] { --primary: red; }',
  directory: '/x/acme',
}

/** The catalog with `acme` only; `default` is absent on purpose. */
export function templatesWithAcme(): TemplateFake {
  return new TemplateFake([TEMPLATE_ENTRY])
}
