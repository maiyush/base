import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { Introspect } from '#scripts/openapi/introspect'

/**
 * The generator reads controllers and use-cases as source; what it cannot
 * read leaves an error or a guard out of the published contract.
 */
describe('Introspect', () => {
  const expression = (code: string): ts.Expression => {
    const source = ts.createSourceFile(
      'x.ts',
      `const value = ${code}`,
      ts.ScriptTarget.Latest,
      true,
    )
    const [statement] = source.statements
    if (!statement || !ts.isVariableStatement(statement))
      throw new Error('expected a variable statement')
    const initializer = statement.declarationList.declarations[0]?.initializer
    if (!initializer) throw new Error('expected an initializer')
    return initializer
  }

  describe('readErrors', () => {
    it('descends into the static member of a translation class', () => {
      const source = ts.createSourceFile(
        `${process.cwd()}/app/features/workspace/rows/bulk/bulk.use-case.ts`,
        [
          "import { ErrorTranslation } from '#exceptions/handler'",
          'ErrorTranslation.bulkFilterException(t, refusal)',
        ].join('\n'),
        ts.ScriptTarget.Latest,
        true,
      )
      expect(Introspect.readErrors(source)).toEqual([
        expect.objectContaining({ status: 400, code: 'INVALID_BULK_FILTER' }),
      ])
    })
  })

  describe('dedupErrors', () => {
    it('keeps the first error of each status and code pair', () => {
      expect(
        Introspect.dedupErrors([
          { status: 404, code: 'TABLE_NOT_FOUND', message: 'first' },
          { status: 404, code: 'TABLE_NOT_FOUND', message: 'second' },
          { status: 403, code: 'TABLE_NOT_FOUND', message: 'other status' },
        ]),
      ).toEqual([
        { status: 404, code: 'TABLE_NOT_FOUND', message: 'first' },
        { status: 403, code: 'TABLE_NOT_FOUND', message: 'other status' },
      ])
    })
  })

  describe('literalOf', () => {
    it('reads scalars, arrays and objects', () => {
      expect(
        Introspect.literalOf(
          expression(`{ a: 'x', 'b': 2, c: [true, false, null] }`),
        ),
      ).toEqual({ a: 'x', b: 2, c: [true, false, null] })
    })

    it('joins string concatenation', () => {
      expect(Introspect.literalOf(expression(`'parte um ' + 'dois'`))).toBe(
        'parte um dois',
      )
    })

    it('reads an upper-case enum member as its value', () => {
      expect(
        Introspect.literalOf(expression('AREA_CAPABILITY.MANAGE_USERS')),
      ).toBe('MANAGE_USERS')
    })

    it('does not read a plain property access as an enum', () => {
      expect(Introspect.literalOf(expression('error.code'))).toBeUndefined()
    })

    it('does not guess a value it cannot read', () => {
      expect(Introspect.literalOf(expression('compute()'))).toBeUndefined()
    })
  })

  describe('validatedParts', () => {
    const handler = (requestType: string): ts.MethodDeclaration => {
      const source = ts.createSourceFile(
        'x.ts',
        `class C { async handle(request: ${requestType}) {} }`,
        ts.ScriptTarget.Latest,
        true,
      )
      const [declaration] = source.statements
      if (!declaration || !ts.isClassDeclaration(declaration))
        throw new Error('expected a class')
      const [member] = declaration.members
      if (!member || !ts.isMethodDeclaration(member))
        throw new Error('expected a method')
      return member
    }

    it('reads the part and the validator of a one-part request type', () => {
      expect(
        Introspect.validatedParts(
          handler('FastifyRequest<ValidatedBody<typeof XCreateValidator>>'),
        ),
      ).toEqual([{ slot: 'body', name: 'XCreateValidator' }])
    })

    it('reads each key of a validator that validates the parts together', () => {
      expect(
        Introspect.validatedParts(
          handler(
            "FastifyRequest<ValidatedParts<typeof XUpdateValidator, 'params' | 'body'>>",
          ),
        ),
      ).toEqual([
        { slot: 'params', name: 'XUpdateValidator', part: 'params' },
        { slot: 'body', name: 'XUpdateValidator', part: 'body' },
      ])
    })

    it('reads nothing from a plain request', () => {
      expect(Introspect.validatedParts(handler('FastifyRequest'))).toEqual([])
    })
  })

  describe('toAlias', () => {
    it('keeps an alias specifier as it is', () => {
      expect(
        Introspect.toAlias(
          '#exceptions/handler',
          '/repo/app/features/x.ts',
          '/repo',
        ),
      ).toBe('#exceptions/handler')
    })

    it('turns a relative specifier into the project alias', () => {
      expect(
        Introspect.toAlias(
          '../../exceptions/handler',
          '/repo/app/features/row/x.ts',
          '/repo',
        ),
      ).toBe('#exceptions/handler')
    })
  })
})
