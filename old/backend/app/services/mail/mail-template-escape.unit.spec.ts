import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ejs from 'ejs'
import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'

const TEMPLATES = join(process.cwd(), 'resources', 'templates', 'email')

/** What `buildTemplate` delivers to every template: the language and the translation. */
const LOCALE = { locale: 'pt-BR', t: new I18nService().translator('pt-BR') }

/**
 * The name comes from the sign-up: whoever creates the account writes whatever they want in it. Before,
 * `user-account-changed` concatenated the name into an HTML string and printed it
 * with `<%-`, which does not escape — `<a href=...>` in the name became a clickable link in the
 * email the platform signs.
 */
describe('email templates escape user data', () => {
  const NAME = '<img src=x onerror=alert(1)><a href="https://ataca.nte">x</a>'

  it.each(['old', 'new', 'other'])(
    'user-account-changed (%s) escapa o nome',
    async (recipientType) => {
      const html = await ejs.renderFile(
        join(TEMPLATES, 'user-account-changed.ejs'),
        { ...LOCALE, name: NAME, recipientType, changes: ['Email'] },
      )

      expect(html).not.toContain('<img src=x')
      expect(html).not.toContain('<a href="https://ataca.nte"')
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    },
  )

  it('no template prints without escaping (<%-)', () => {
    const inseguros = readdirSync(TEMPLATES)
      .filter((file) => file.endsWith('.ejs'))
      .filter((file) =>
        readFileSync(join(TEMPLATES, file), 'utf8').includes('<%-'),
      )

    expect(inseguros).toEqual([])
  })

  /**
   * `notification.ejs` turned into a button any value with the
   * `http` prefix. The card title and the forum message excerpt belong to the user:
   * an external URL there became an "Acessar" button in a platform email.
   */
  describe('notification: button only for a platform link', () => {
    const platformUrl = 'https://app.lowcodejs.test'

    async function render(data: Record<string, string>): Promise<string> {
      return await ejs.renderFile(join(TEMPLATES, 'notification.ejs'), {
        ...LOCALE,
        title: 'T',
        message: 'M',
        data,
        platformUrl,
      })
    }

    it('a platform link becomes a button', async () => {
      const html = await render({ Acessar: platformUrl + '/tables/x/row/1' })

      expect(html).toContain('href="' + platformUrl + '/tables/x/row/1"')
    })

    it('an external URL stays as text', async () => {
      const html = await render({ Card: 'https://ataca.nte/login' })

      expect(html).not.toContain('href="https://ataca.nte/login"')
      expect(html).toContain('https://ataca.nte/login')
    })

    it('a domain with the same prefix does not pass', async () => {
      const html = await render({ Card: platformUrl + '.ataca.nte/x' })

      expect(html).not.toContain('href="' + platformUrl + '.ataca.nte/x"')
    })
  })

  /**
   * The public sign-up mails the owner of an already registered
   * address, and the greeting carried the name the anonymous requester typed
   * (a phishing lure in a platform-signed email).
   */
  it('sign-up-existing does not echo the requester-supplied name', async () => {
    const lure = 'Sua conta sera suspensa. Confirme em https://evil.example'
    const html = await ejs.renderFile(join(TEMPLATES, 'sign-up-existing.ejs'), {
      ...LOCALE,
      name: lure,
      email: 'vitima@example.com',
    })

    expect(html).not.toContain('evil.example')
    expect(html).toContain('vitima@example.com')
  })
})

/** `i18n.md` §3: the e-mail goes out in the account language, and no sentence is left out. */
describe('email templates in the account language', () => {
  const i18n = new I18nService()

  it.each(readdirSync(TEMPLATES).filter((file) => file.endsWith('.ejs')))(
    '%s renders in English without a Portuguese sentence',
    async (file) => {
      const html = await ejs.renderFile(join(TEMPLATES, file), {
        locale: 'en',
        t: i18n.translator('en'),
        name: 'Ana',
        email: 'ana@x.com',
        code: '123456',
        recipientType: 'old',
        changes: [],
        title: 'T',
        message: 'M',
        data: {},
        loginUrl: 'https://app.test',
        platformUrl: 'https://app.test',
      })

      expect(html).toContain('<html lang="en">')
      expect(html).toContain('All rights reserved.')
      expect(html).not.toMatch(/Olá|Todos os direitos|não responda|Você|você/)
    },
  )
})
