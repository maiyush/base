import { FIELD_FORMAT, FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import type { FieldCreatePayload } from '@lowcodejs/shared'
import { DmnModdle } from 'dmn-moddle'
import type { DmnElement } from 'dmn-moddle'
import { Service } from 'fastify-decorators'

import SlugService from '#services/slug/slug.service'

import type { BpmServiceKind } from './bpm-process.types'
import type { ParsedElement } from './bpmn-diagram.service'

export type CompiledDmn = {
  code: string
  /** Expressions the compiler did not translate (rule:column: text). */
  skipped: Array<string>
}

export type FormSchema = { components?: Array<FormComponent> }

export type FormComponent = {
  type?: string
  key?: string
  label?: string
  values?: Array<{ label?: string; value?: string }>
  validate?: { required?: boolean }
  decimalDigits?: number
  subtype?: string
  components?: Array<FormComponent>
}

// ── snippets ──────────────────────────────────────────────────────────────

/** The skeleton the sandbox requires: an async IIFE (see `vm-runner`). */
const EMPTY_METHOD = '(async () => {\n})();'

const CLOSING = '})();'

/** The empty skeleton left when the last block goes away. */
const EMPTY_METHOD_REGEX = /^\s*\(async \(\) => \{\s*\}\)\(\);\s*$/

/**
 * The line terminators JavaScript accepts in source. Element name and
 * cell text come from the diagram XML, which the user writes: one of them raw
 * in the generated script ends the comment or the string and the rest becomes code that
 * runs in the table's `beforeSave`/`afterSave`.
 */
const LINE_TERMINATORS = /[\n\r\u2028\u2029]/g

const ESCAPED_TERMINATOR: Record<string, string> = {
  '\n': '\\n',
  '\r': '\\r',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
}

// ── DMN ───────────────────────────────────────────────────────────────────

type Column = { slug: string; label: string }

const ANY = new Set(['', '-'])
const SUPPORTED_POLICY = new Set(['FIRST', 'UNIQUE', 'ANY', undefined])

type Literal = { js: string; kind: 'string' | 'number' | 'boolean' }

/**
 * The variable in the literal's form: `field.get()` returns **text** for the
 * INTEGER/DECIMAL fields (and for the booleans), so `=== 1000` and
 * `[1, 2].includes(x)` never matched — only `<`/`>` passed, through coercion.
 */
const COERCE: Record<Literal['kind'], (variable: string) => string> = {
  string: (variable) => variable,
  number: (variable) => `Number(${variable})`,
  boolean: (variable) => `String(${variable})`,
}

// ── form-js ───────────────────────────────────────────────────────────────

type Mapped = {
  type: FieldCreatePayload['type']
  format: FieldCreatePayload['format']
  multiple: boolean
}

/** form-js type -> field type and format. A table, not an `if` chain. */
const MAP_BY_TYPE = {
  textfield: {
    type: FIELD_TYPE.TEXT_SHORT,
    format: FIELD_FORMAT.ALPHA_NUMERIC,
    multiple: false,
  },
  textarea: {
    type: FIELD_TYPE.TEXT_LONG,
    format: FIELD_FORMAT.PLAIN_TEXT,
    multiple: false,
  },
  number: {
    type: FIELD_TYPE.TEXT_SHORT,
    format: FIELD_FORMAT.INTEGER,
    multiple: false,
  },
  datetime: {
    type: FIELD_TYPE.DATE,
    format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
    multiple: false,
  },
  select: { type: FIELD_TYPE.DROPDOWN, format: null, multiple: false },
  radio: { type: FIELD_TYPE.DROPDOWN, format: null, multiple: false },
  checklist: { type: FIELD_TYPE.DROPDOWN, format: null, multiple: true },
  taglist: { type: FIELD_TYPE.DROPDOWN, format: null, multiple: true },
  checkbox: { type: FIELD_TYPE.DROPDOWN, format: null, multiple: false },
} as const satisfies Record<string, Mapped>

const NATIVE_SLUGS = new Set([
  '_id',
  'creator',
  'createdAt',
  'updatedAt',
  'updater',
  'status',
  'trashedAt',
])

/**
 * Everything the mapping **generates**: the code block of each element, the
 * compiled form of a DMN decision table and the table fields that come out of a
 * form-js form. Depends on `SlugService` for the field slugs.
 */
@Service()
export default class BpmnCodegenService {
  constructor(private readonly slug: SlugService) {}

  /** One snippet per service type. A table instead of an `if` chain (rule 6). */
  private readonly serviceSnippets = {
    email: (name: string, titleSlug: string): string =>
      [
        `// ${this.comment(name)}`,
        '{',
        '  const to = await users.emails([context.userId]); // ajuste os destinatários',
        `  const assunto = ${this.quote(`Processo: ${name}`)};`,
        `  const corpo = 'Registro ' + (field.get(${this.quote(titleSlug)}) ?? '') + ' avançou para ' + ${this.quote(name)} + '.';`,
        '  await email.send(to, assunto, corpo);',
        '}',
      ].join('\n'),
    notify: (name: string): string =>
      [
        `// ${this.comment(name)}`,
        `await notify.send({ userIds: [context.userId], title: ${this.quote(name)} });`,
      ].join('\n'),
    custom: (name: string): string =>
      `// TODO: implemente a tarefa de serviço ${this.quote(name)}`,
  } as const satisfies Record<
    BpmServiceKind,
    (name: string, titleSlug: string) => string
  >

  /**
   * The code the mapping stores in the table methods lives between two
   * markers per element. Re-mapping swaps only the block; removing deletes only the
   * block; what the administrator wrote outside of it survives.
   */
  private startMarker(id: string): string {
    return `// @bpmn:${id} start`
  }

  private endMarker(id: string): string {
    return `// @bpmn:${id} end`
  }

  private blockRegex(id: string): RegExp {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(
      `\\n?[ \\t]*// @bpmn:${escaped} start[\\s\\S]*?// @bpmn:${escaped} end[ \\t]*\\n?`,
    )
  }

  private indent(body: string): string {
    return body
      .split('\n')
      .map((line) => {
        if (line.length === 0) return line
        return `  ${line}`
      })
      .join('\n')
  }

  /** Inserts or replaces the element's block inside the method's IIFE. */
  upsertSnippet(code: string, id: string, body: string): string {
    const block = this.indent(
      `${this.startMarker(id)}\n${body.trim()}\n${this.endMarker(id)}`,
    )
    const base = this.removeSnippet(code, id)

    let source = base.trim()
    if (source.length === 0) source = EMPTY_METHOD

    const at = source.lastIndexOf(CLOSING)
    // A hand-written method without the standard closing: the block goes at the end, and the
    // administrator adjusts. Better visible than lost.
    if (at < 0) return `${source}\n${block}\n`

    const head = source.slice(0, at).replace(/\s+$/, '')
    return `${head}\n${block}\n${source.slice(at)}\n`
  }

  /**
   * Deletes the element's block; without a block, returns the code as it was. If
   * what is left is only the empty IIFE skeleton, returns `''`.
   */
  removeSnippet(code: string, id: string): string {
    const remaining = code.replace(this.blockRegex(id), '\n')
    // Only the skeleton the upsert itself created is left: the method goes back to empty.
    if (EMPTY_METHOD_REGEX.test(remaining)) return ''
    return remaining
  }

  /** Single quotes escaped so the snippet does not break with a name like "l'eau". */
  private quote(text: string): string {
    const escaped = text
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(
        LINE_TERMINATORS,
        (terminator) => ESCAPED_TERMINATOR[terminator] ?? terminator,
      )
    return `'${escaped}'`
  }

  /** Text that goes into a `//` or `/* *\/` comment: on a single line, without closing it. */
  private comment(text: string): string {
    return text.replace(LINE_TERMINATORS, ' ').replace(/\*\//g, '* /')
  }

  /**
   * `titleSlug` is the text field that identifies the record in the message —
   * the first `TEXT_SHORT` of the source table, or `nome` when there is none.
   */
  serviceSnippet(
    kind: BpmServiceKind,
    name: string,
    titleSlug: string,
  ): string {
    return this.serviceSnippets[kind](name, titleSlug)
  }

  /** The gateway becomes an `if` with the branches documented from the outgoing flows. */
  gatewaySnippet(element: ParsedElement): string {
    const branches = element.outgoing
      .map(
        (flow) =>
          `${this.quote(flow.flowName || flow.targetId)} → ${this.comment(flow.targetName || flow.targetId)}`,
      )
      .join('; ')
    const lines = [
      `// ${this.comment(element.name)}`,
      '{',
      `  // Fluxos de saída: ${branches || '(nenhum)'}`,
      `  const decisao = field.get('status-processo'); // TODO: condição do gateway ${this.quote(element.name)}`,
    ]
    for (const flow of element.outgoing) {
      lines.push(
        `  if (decisao === ${this.quote(flow.flowName || flow.targetId)}) { /* ${this.comment(flow.targetName || flow.targetId)} */ }`,
      )
    }
    lines.push('}')
    return lines.join('\n')
  }

  /** Without DMN, the business rule goes in as a skeleton. */
  businessRuleSnippet(name: string): string {
    return [
      `// ${this.comment(name)}`,
      `// TODO: regra de negócio ${this.quote(name)} — edite a decisão no BPM Modeler`,
    ].join('\n')
  }

  /** A FEEL literal to JS: `"x"` → `'x'`; number and boolean pass, with the type. */
  private literal(text: string): Literal | null {
    const trimmed = text.trim()
    if (/^"[^"]*"$/.test(trimmed))
      return { js: this.quote(trimmed.slice(1, -1)), kind: 'string' }
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return { js: trimmed, kind: 'number' }
    if (trimmed === 'true' || trimmed === 'false')
      return { js: trimmed, kind: 'boolean' }
    return null
  }

  private operand(variable: string, value: Literal): string {
    return COERCE[value.kind](variable)
  }

  private literalJs(value: Literal): string {
    if (value.kind === 'boolean') return this.quote(value.js)
    return value.js
  }

  /** The JS condition of an input cell; `null` when there is no translation. */
  private compileEntry(variable: string, text: string): string | null {
    const trimmed = text.trim()
    if (ANY.has(trimmed)) return 'true'

    const negated = trimmed.match(/^not\((.*)\)$/)?.[1]
    if (negated !== undefined) {
      const inner = this.compileEntry(variable, negated)
      if (!inner) return null
      return `!(${inner})`
    }

    const [, comparator, rhs] = trimmed.match(/^(<=|>=|<|>)\s*(.+)$/) ?? []
    if (comparator && rhs) {
      const value = this.literal(rhs)
      if (!value) return null
      return `${this.operand(variable, value)} ${comparator} ${this.literalJs(value)}`
    }

    if (trimmed.includes(',')) {
      const values = trimmed.split(',').map((part) => this.literal(part))
      const [first] = values
      if (!first || values.some((value) => value === null)) return null
      const list = values.flatMap((value) => {
        if (!value) return []
        return [this.literalJs(value)]
      })
      return `[${list.join(', ')}].includes(${this.operand(variable, first)})`
    }

    const value = this.literal(trimmed)
    if (!value) return null
    return `${this.operand(variable, value)} === ${this.literalJs(value)}`
  }

  private findDecisionTable(root: DmnElement): DmnElement | null {
    for (const element of root.drgElement ?? []) {
      if (!element.$instanceOf('dmn:Decision')) continue
      const logic = element.decisionLogic
      if (logic?.$instanceOf('dmn:DecisionTable')) return logic
    }
    return null
  }

  /**
   * Compiles the DMN's first decision table into `if`/`else if`. Covers the
   * common FEEL (literal, comparison, list, `not()`, `-`); the rest becomes a `TODO`
   * with the original expression. Hit policy FIRST/UNIQUE/ANY; the others are marked.
   */
  async compileDmn(xml: string, name: string): Promise<CompiledDmn> {
    const { rootElement } = await new DmnModdle().fromXML(xml)
    const table = this.findDecisionTable(rootElement)
    const skipped: Array<string> = []

    if (!table) {
      return {
        code: `// ${this.comment(name)}\n// TODO: o DMN não tem tabela de decisão`,
        skipped: ['sem tabela de decisão'],
      }
    }

    const inputs: Array<Column> = (table.input ?? []).map((input, index) => {
      const label =
        input.label || input.inputExpression?.text || `entrada${index + 1}`
      return { slug: this.slug.normalize(label), label }
    })
    const outputs: Array<Column> = (table.output ?? []).map((output, index) => {
      const label = output.label || output.name || `saida${index + 1}`
      return { slug: this.slug.normalize(label), label }
    })

    const lines: Array<string> = [`// ${this.comment(name)}`, '{']
    lines.push('  const _in = {')
    inputs.forEach((input, index) => {
      lines.push(
        `    i${index}: field.get(${this.quote(input.slug)}), // ${this.comment(input.label)}`,
      )
    })
    lines.push('  };')

    if (!SUPPORTED_POLICY.has(table.hitPolicy)) {
      skipped.push(`hit policy ${table.hitPolicy}`)
      lines.push(
        `  // TODO: hit policy ${this.comment(String(table.hitPolicy))} não é compilada; regras abaixo em FIRST`,
      )
    }

    ;(table.rule ?? []).forEach((rule, ruleIndex) => {
      const conditions: Array<string> = []
      ;(rule.inputEntry ?? []).forEach((entry, index) => {
        const compiled = this.compileEntry(`_in.i${index}`, entry.text ?? '')
        if (compiled === null) {
          skipped.push(
            `regra ${ruleIndex + 1}, ${inputs[index]?.label ?? index}: ${entry.text}`,
          )
          conditions.push(`false /* TODO: ${this.comment(entry.text ?? '')} */`)
          return
        }
        if (compiled !== 'true') conditions.push(compiled)
      })

      let keyword = '  if'
      if (ruleIndex > 0) keyword = '  else if'
      let condition = conditions.join(' && ')
      if (condition.length === 0) condition = 'true'
      lines.push(`${keyword} (${condition}) {`)
      ;(rule.outputEntry ?? []).forEach((entry, index) => {
        const output = outputs[index]
        if (!output) return
        const value = this.literal(entry.text ?? '')
        if (value === null) {
          skipped.push(`regra ${ruleIndex + 1}, ${output.label}: ${entry.text}`)
          lines.push(
            `    // TODO: ${this.comment(output.label)} = ${this.comment(entry.text ?? '')}`,
          )
          return
        }
        lines.push(`    field.set(${this.quote(output.slug)}, ${value.js});`)
      })
      lines.push('  }')
    })

    lines.push('}')
    if (skipped.length > 0) {
      lines.push(
        `// Não compilado (edite a decisão no BPM Modeler): ${this.comment(skipped.join('; '))}`,
      )
    }

    return { code: lines.join('\n'), skipped }
  }

  private isMappable(type: string): type is keyof typeof MAP_BY_TYPE {
    return Object.hasOwn(MAP_BY_TYPE, type)
  }

  private flatten(components: Array<FormComponent>): Array<FormComponent> {
    const flat: Array<FormComponent> = []
    for (const component of components) {
      if (component.components) flat.push(...this.flatten(component.components))
      else flat.push(component)
    }
    return flat
  }

  private dropdownOf(
    component: FormComponent,
  ): Array<{ id: string; label: string; color: string | null }> {
    if (component.type === 'checkbox') {
      return [
        { id: crypto.randomUUID(), label: 'Sim', color: null },
        { id: crypto.randomUUID(), label: 'Não', color: null },
      ]
    }
    return (component.values ?? [])
      .filter((option) => option.label || option.value)
      .map((option) => ({
        id: crypto.randomUUID(),
        label: option.label || option.value || '',
        color: null,
      }))
  }

  /**
   * The form-js components become the fields of the new table. Only what
   * carries data goes in; `group`/`dynamiclist` are flattened; a native field
   * slug gets a suffix.
   */
  fieldsFromFormSchema(schema: FormSchema): Array<FieldCreatePayload> {
    const fields: Array<FieldCreatePayload> = []
    const seen = new Set<string>()

    for (const component of this.flatten(schema.components ?? [])) {
      const type = component.type ?? ''
      if (!this.isMappable(type)) continue

      const mapped: Mapped = MAP_BY_TYPE[type]
      let format = mapped.format
      if (type === 'number' && (component.decimalDigits ?? 0) > 0) {
        format = FIELD_FORMAT.DECIMAL
      }

      const name = component.label || component.key || type
      let slug =
        this.slug.normalize(component.key || name) || this.slug.normalize(name)
      if (NATIVE_SLUGS.has(slug)) slug = `${slug}-campo`
      let suffix = 2
      const base = slug
      while (seen.has(slug)) {
        slug = `${base}-${suffix}`
        suffix += 1
      }
      seen.add(slug)

      fields.push(
        FieldPresets.create({
          name,
          slug,
          type: mapped.type,
          required: component.validate?.required === true,
          multiple: mapped.multiple,
          format,
          dropdown: this.dropdownOf(component),
        }),
      )
    }

    return fields
  }
}
