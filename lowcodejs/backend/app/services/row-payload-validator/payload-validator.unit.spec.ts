import { FIELD_FORMAT } from '@lowcodejs/shared'
import type { RowPayload } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import RowPayloadValidatorService from '#services/row-payload-validator/row-payload-validator.service'
import { fromContainer } from '#tests/di-fixtures'

/** The front accepted `3,14` and the API answered 422. */
describe('RowPayloadValidator decimal pt-BR', () => {
  // The real graph, through the same production registry (`di-registry`).
  const validator = fromContainer<RowPayloadValidatorService>(
    RowPayloadValidatorService,
  )

  const field = FieldFactory.makeTextShortField({
    slug: 'preco',
    name: 'Preco',
    format: FIELD_FORMAT.DECIMAL,
  })

  it('normalizes comma to dot and accepts', async () => {
    const payload: RowPayload = { preco: '3,14' }
    expect(await validator().validate(payload, [field])).toBeNull()
    expect(payload.preco).toBe('3.14')
  })

  it('accepts thousands with dot and decimal with comma (1.234,56)', async () => {
    const payload: RowPayload = { preco: '1.234,56' }
    expect(await validator().validate(payload, [field])).toBeNull()
    expect(payload.preco).toBe('1234.56')
  })

  it('refuses broken grouping', async () => {
    const errors = await validator().validate({ preco: '1.23,4' }, [field])
    expect(errors?.preco).toBe('Deve ser um número decimal')
  })

  it('refuses thousands without decimals, which the database would store as text', async () => {
    const errors = await validator().validate({ preco: '1.234.567' }, [field])
    expect(errors?.preco).toBe('Deve ser um número decimal')
  })
})

/**
 * The same `RowSchemaBuilder` as the form (`shared/src/dynamic/`): what the
 * screen refuses, the API refuses (`architecture.md` §10).
 */
describe('RowPayloadValidator through the RowSchemaBuilder', () => {
  const validator = fromContainer<RowPayloadValidatorService>(
    RowPayloadValidatorService,
  )

  it('a URL outside the format fails through the builder rule', async () => {
    const field = FieldFactory.makeTextShortField({
      slug: 'site',
      name: 'Site',
      format: FIELD_FORMAT.URL,
    })
    const errors = await validator().validate({ site: 'exemplo.com' }, [field])
    expect(errors?.site).toBe('Formato de URL inválido')
    expect(
      await validator().validate({ site: 'https://exemplo.com' }, [field]),
    ).toBeNull()
  })

  it('ALPHA_NUMERIC is free text, the short text default', async () => {
    const field = FieldFactory.makeTextShortField({
      slug: 'codigo',
      name: 'Codigo',
      format: FIELD_FORMAT.ALPHA_NUMERIC,
    })
    expect(
      await validator().validate({ codigo: 'Ana Maria' }, [field]),
    ).toBeNull()
  })

  it('text that is not text fails through the builder shape', async () => {
    const field = FieldFactory.makeTextShortField({
      slug: 'titulo',
      name: 'Titulo',
    })
    const errors = await validator().validate({ titulo: ['a'] }, [field])
    expect(errors?.titulo).toBe('Deve ser um texto')
  })
})

/**
 * A text field without a cap: a single value took the whole `bodyLimit`, and with the
 * anonymous form each submission wrote 1 MB (`backend.md`
 * §3: every text has a cap).
 */
describe('RowPayloadValidator text cap', () => {
  const validator = fromContainer<RowPayloadValidatorService>(
    RowPayloadValidatorService,
  )

  const short = FieldFactory.makeTextShortField({
    slug: 'titulo',
    name: 'Titulo',
  })
  const long = FieldFactory.makeTextLongField({ slug: 'corpo', name: 'Corpo' })

  it('short text accepts up to 1,000 characters', async () => {
    expect(
      await validator().validate({ titulo: 'a'.repeat(1_000) }, [short]),
    ).toBeNull()
  })

  it('short text refuses above 1,000 characters', async () => {
    const errors = await validator().validate({ titulo: 'a'.repeat(1_001) }, [
      short,
    ])
    expect(errors?.titulo).toBe('Use no máximo 1000 caracteres')
  })

  it('long text accepts up to 200,000 characters', async () => {
    expect(
      await validator().validate({ corpo: 'a'.repeat(200_000) }, [long]),
    ).toBeNull()
  })

  it('long text refuses above 200,000 characters', async () => {
    const errors = await validator().validate({ corpo: 'a'.repeat(200_001) }, [
      long,
    ])
    expect(errors?.corpo).toBe('Use no máximo 200000 caracteres')
  })
})
