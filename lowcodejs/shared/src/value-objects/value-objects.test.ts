import { describe, expect, it } from 'vitest'

import { Cnpj } from './cnpj.js'
import { Cpf } from './cpf.js'
import { Email } from './email.js'
import { Phone } from './phone.js'
import { Slug } from './slug.js'

describe('Cpf', () => {
  it('accepts a CPF whose check digits match, masked or not', () => {
    expect(Cpf.isValid('529.982.247-25')).toBe(true)
    expect(Cpf.isValid('52998224725')).toBe(true)
  })

  it('refuses wrong check digits, a repeated run and the wrong length', () => {
    expect(Cpf.isValid('123.456.789-00')).toBe(false)
    expect(Cpf.isValid('111.111.111-11')).toBe(false)
    expect(Cpf.isValid('529.982.247-2')).toBe(false)
  })

  it('stores only the 11 digits, apart from the check digits', () => {
    expect(Cpf.isStored('12345678900')).toBe(true)
    expect(Cpf.isStored('123.456.789-00')).toBe(false)
  })

  it('parse turns the mask into the digits and leaves the rest as it came', () => {
    expect(Cpf.parse('529.982.247-25')).toBe('52998224725')
    expect(Cpf.parse('52998224725')).toBe('52998224725')
    expect(Cpf.parse('529.982')).toBe('529.982')
    expect(Cpf.parse(42)).toBe(42)
  })

  it('display shows the stored digits in the mask, and anything else as is', () => {
    expect(Cpf.display('52998224725')).toBe('529.982.247-25')
    expect(Cpf.display('529.982.247-25')).toBe('529.982.247-25')
    expect(Cpf.display('abc')).toBe('abc')
  })

  it('create keeps the digits, formats with the mask and compares by value', () => {
    const masked = Cpf.create('529.982.247-25')
    const bare = Cpf.create('52998224725')
    if (masked.isLeft() || bare.isLeft()) throw new Error('expected a CPF')

    expect(masked.value.value).toBe('52998224725')
    expect(masked.value.format()).toBe('529.982.247-25')
    expect(masked.value.equals(bare.value)).toBe(true)
  })

  it('create refuses an invalid CPF with its code', () => {
    const result = Cpf.create('123.456.789-00')

    expect(result.isLeft() && result.value).toEqual({ code: 'CPF_INVALID' })
  })
})

describe('Cnpj', () => {
  it('accepts a CNPJ whose check digits match, masked or not', () => {
    expect(Cnpj.isValid('11.222.333/0001-81')).toBe(true)
    expect(Cnpj.isValid('11222333000181')).toBe(true)
  })

  it('refuses wrong check digits and a repeated run', () => {
    expect(Cnpj.isValid('11.222.333/0001-80')).toBe(false)
    expect(Cnpj.isValid('00.000.000/0000-00')).toBe(false)
  })

  it('stores only the 14 digits, apart from the check digits', () => {
    expect(Cnpj.isStored('11222333000180')).toBe(true)
    expect(Cnpj.isStored('11.222.333/0001-80')).toBe(false)
  })

  it('parse and display move between the mask and the digits', () => {
    expect(Cnpj.parse('11.222.333/0001-81')).toBe('11222333000181')
    expect(Cnpj.display('11222333000181')).toBe('11.222.333/0001-81')
  })

  it('create keeps the digits and formats with the mask', () => {
    const result = Cnpj.create('11222333000181')
    if (result.isLeft()) throw new Error('expected a CNPJ')

    expect(result.value.value).toBe('11222333000181')
    expect(result.value.format()).toBe('11.222.333/0001-81')
  })

  it('create refuses an invalid CNPJ with its code', () => {
    const result = Cnpj.create('11.222.333/0001-80')

    expect(result.isLeft() && result.value).toEqual({ code: 'CNPJ_INVALID' })
  })
})

describe('Email', () => {
  it('keeps the e-mails the old pattern accepted and refuses the rest', () => {
    expect(Email.isValid('ana@exemplo.com')).toBe(true)
    expect(Email.isValid('ana@sub.exemplo.com.br')).toBe(true)
    expect(Email.isValid('ana@.exemplo.com')).toBe(true)
    expect(Email.isValid('ana@exemplo.com.')).toBe(true)
    expect(Email.isValid('ana@exemplo')).toBe(false)
    expect(Email.isValid('ana@exemplo.')).toBe(false)
    expect(Email.isValid('ana@.com')).toBe(false)
    expect(Email.isValid('ana exemplo@x.com')).toBe(false)
  })

  it('runs in linear time on a run of dots', () => {
    const started = performance.now()

    expect(Email.isValid(`a@${'.'.repeat(50_000)}@`)).toBe(false)
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('create trims and lowercases, and compares by value', () => {
    const upper = Email.create('  Ana@Exemplo.COM ')
    const lower = Email.create('ana@exemplo.com')
    if (upper.isLeft() || lower.isLeft()) throw new Error('expected an e-mail')

    expect(upper.value.value).toBe('ana@exemplo.com')
    expect(upper.value.equals(lower.value)).toBe(true)
  })

  it('create refuses an invalid e-mail with its code', () => {
    const result = Email.create('ana@exemplo')

    expect(result.isLeft() && result.value).toEqual({ code: 'EMAIL_INVALID' })
  })
})

describe('Phone', () => {
  it('stores the landline and the mobile as digits only', () => {
    expect(Phone.isValid('1134567890')).toBe(true)
    expect(Phone.isValid('11934567890')).toBe(true)
  })

  it('refuses the mask and a number too short', () => {
    expect(Phone.isValid('(11) 93456-7890')).toBe(false)
    expect(Phone.isValid('193456789')).toBe(false)
  })

  it('parse takes the mask off, with or without the space after the area code', () => {
    expect(Phone.parse('(11) 93456-7890')).toBe('11934567890')
    expect(Phone.parse('(11)3456-7890')).toBe('1134567890')
    expect(Phone.parse('11 9345')).toBe('11 9345')
  })

  it('create keeps the digits and formats them back', () => {
    const mobile = Phone.create('11934567890')
    const landline = Phone.create('1134567890')
    if (mobile.isLeft() || landline.isLeft())
      throw new Error('expected a phone')

    expect(mobile.value.value).toBe('11934567890')
    expect(mobile.value.format()).toBe('(11) 93456-7890')
    expect(landline.value.format()).toBe('(11) 3456-7890')
  })

  it('create refuses an invalid phone with its code', () => {
    const result = Phone.create('(11) 93456-7890')

    expect(result.isLeft() && result.value).toEqual({ code: 'PHONE_INVALID' })
  })
})

describe('Slug', () => {
  it('accepts lowercase words joined by single hyphens', () => {
    expect(Slug.isValid('clientes')).toBe(true)
    expect(Slug.isValid('ordem-de-servico-2')).toBe(true)
  })

  it('refuses uppercase, accents, a leading, trailing or double hyphen', () => {
    expect(Slug.isValid('Clientes')).toBe(false)
    expect(Slug.isValid('serviço')).toBe(false)
    expect(Slug.isValid('-clientes')).toBe(false)
    expect(Slug.isValid('clientes-')).toBe(false)
    expect(Slug.isValid('a--b')).toBe(false)
  })

  it('refuses a slug outside the length bounds', () => {
    expect(Slug.isValid('a')).toBe(false)
    expect(Slug.isValid('a'.repeat(Slug.MAX_LENGTH))).toBe(true)
    expect(Slug.isValid('a'.repeat(Slug.MAX_LENGTH + 1))).toBe(false)
  })

  it('create refuses an invalid slug with its code', () => {
    const valid = Slug.create('clientes')
    const invalid = Slug.create('Clientes')

    expect(valid.isRight() && valid.value.value).toBe('clientes')
    expect(invalid.isLeft() && invalid.value).toEqual({ code: 'SLUG_INVALID' })
  })
})
