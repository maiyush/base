import { Service } from 'fastify-decorators'

/** The JSON Schema `type` an MCP tool argument declares. */
export type McpArgumentType =
  'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array'

/** The schema of an argument, as the tools catalog writes it. */
export type McpArgumentSchema = {
  readonly type: McpArgumentType
  readonly description?: string
  readonly minimum?: number
  readonly maximum?: number
  readonly additionalProperties?: boolean
}

/** The arguments of a `tools/call`, as the MCP client sent them. */
export type McpArguments = Readonly<Record<string, unknown>>

const MATCHES = {
  string: (value) => typeof value === 'string',
  integer: (value) => Number.isInteger(value),
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  object: (value) =>
    typeof value === 'object' && value !== null && !Array.isArray(value),
  array: (value) => Array.isArray(value),
} as const satisfies Record<McpArgumentType, (value: unknown) => boolean>

/**
 * The boundary of MCP tool arguments (`typescript.md` §2.1): the
 * client sends untyped JSON, and it is here, once, that each argument becomes the
 * type the tool reads. Outside here the use-case only receives text, number,
 * boolean or object, or `null` when the argument did not come in that shape.
 */
@Service()
export default class McpArgumentsService {
  /** The value has the shape of the declared JSON Schema `type`. */
  matches(value: unknown, type: McpArgumentType): boolean {
    return MATCHES[type](value)
  }

  /** The argument as text, or `null`. */
  text(args: McpArguments, key: string): string | null {
    const value = args[key]
    if (typeof value === 'string') return value
    return null
  }

  /** The argument as a number, or `null`. */
  number(args: McpArguments, key: string): number | null {
    const value = args[key]
    if (typeof value === 'number') return value
    return null
  }

  /** The argument as a boolean, or `null`. */
  boolean(args: McpArguments, key: string): boolean | null {
    const value = args[key]
    if (typeof value === 'boolean') return value
    return null
  }

  /** The argument as an object (not a list), or `null`. */
  object(args: McpArguments, key: string): object | null {
    const value = args[key]
    if (typeof value !== 'object' || value === null) return null
    if (Array.isArray(value)) return null
    return value
  }
}
