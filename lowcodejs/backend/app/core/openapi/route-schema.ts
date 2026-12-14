import type { SwaggerTransform } from '@fastify/swagger'
import type { FastifySchema, FastifySchemaCompiler } from 'fastify'
import { validatorCompiler } from 'fastify-type-provider-zod'

import { ZodRouteSchema } from '#core/openapi/zod-schema'

/** The request parts a route schema validates. */
const REQUEST_PARTS = ['body', 'querystring', 'params', 'headers'] as const

/**
 * The route schema in the kernel: the request parts are the Zod validators of
 * `shared/`, validated by `fastify-type-provider-zod`, and the response stays the
 * JSON Schema derived from the model, serialized by Fastify itself (what
 * `openapi:verify` proves). _doc-lib/fastify-plugins.md#fastify-type-provider-zod,
 * `backend-fastify.md` §2.
 */
export class RouteSchema {
  /**
   * Validates a Zod part with the type provider. A JSON Schema part is the upload
   * body a route only declares in `docs` for the document (multipart, read field by
   * field in the handler): it is not the compiler's to judge, and goes through as it
   * came.
   */
  static readonly validatorCompiler: FastifySchemaCompiler<unknown> = (
    route,
  ) => {
    const { schema } = route
    if (ZodRouteSchema.isDocumented(schema)) {
      return validatorCompiler({ ...route, schema })
    }
    return (data: unknown): { value: unknown } => ({ value: data })
  }

  /**
   * What `@fastify/swagger` publishes: each Zod request part as the JSON Schema the
   * generator writes (`ZodRouteSchema.toRouteSchema`), so the document stays the
   * same; the response and the prose go as they are.
   */
  static readonly swaggerTransform: SwaggerTransform<FastifySchema> = ({
    schema,
    url,
  }) => {
    if (!schema) return { schema, url }
    const transformed: FastifySchema = { ...schema }
    for (const part of REQUEST_PARTS) {
      const value = schema[part]
      if (ZodRouteSchema.isDocumented(value)) {
        transformed[part] = ZodRouteSchema.toRouteSchema(value)
      }
    }
    return { schema: transformed, url }
  }
}
