import type { Translate } from '#core/i18n'
import type {
  DataDriverChoiceError,
  SetupStepError,
} from '#domain/setting/setting.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The wizard facts as HTTP answers (`domain.md` §2). One function per
 * question, so a step documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function setupStepException(
  t: Translate,
  error: SetupStepError,
): HTTPException {
  if (error.code === 'SETUP_WRONG_STEP') {
    return HTTPException.PreconditionFailed(
      t('setting.setup_wrong_step'),
      'SETUP_WRONG_STEP',
      { expected: error.expected },
    )
  }

  return HTTPException.Conflict(
    t('setting.setup_already_completed'),
    'SETUP_ALREADY_COMPLETED',
  )
}

/** The data-table database was already chosen, and it is immutable. */
export function dataDriverChoiceException(
  t: Translate,
  error: DataDriverChoiceError,
): HTTPException {
  const BY_CODE = {
    DATA_DRIVER_ALREADY_CHOSEN: (): HTTPException =>
      HTTPException.Conflict(
        t('setting.data_driver_already_chosen'),
        'DATA_DRIVER_ALREADY_CHOSEN',
      ),
  } satisfies Record<DataDriverChoiceError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
