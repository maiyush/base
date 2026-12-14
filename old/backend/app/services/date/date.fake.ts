import DateService from './date.service'

/**
 * The real date service on a stopped clock, for unit specs: `now()` answers
 * the given instant, so an assertion never races midnight (`domain.md` §10).
 */
export class DateFake extends DateService {
  constructor(private readonly at: Date) {
    super()
  }

  override now(): Date {
    return new Date(this.at)
  }
}
