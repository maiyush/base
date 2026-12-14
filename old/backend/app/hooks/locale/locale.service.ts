import type { FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import I18nService from '#services/i18n/i18n.service'

@Service()
export default class LocaleHookService {
  constructor(private readonly i18n: I18nService) {}

  handle(request: FastifyRequest): void {
    request.locale = this.i18n.resolve(request.headers['accept-language'])
  }
}
