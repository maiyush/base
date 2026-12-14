import { FIELD_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { MessageKey } from '#core/i18n'

import { UNSUPPORTED_REASON } from './ir.types'
import type { CompatStatus } from './plan.types'

export type CompatVerdict = {
  status: CompatStatus
  /** Explanation in PT-BR. `null` when the pair is `ok`. */
  reason: MessageKey | null
}

type CompatCell = {
  status: CompatStatus
  reason: MessageKey | null
}

const OK: CompatCell = { status: 'ok', reason: null }

/**
 * The matrix, written as a table and not as an `if` chain.
 *
 * Row = type at the SOURCE, column = type at the TARGET. A missing pair is `error`;
 * see the contract for the reason of the default.
 */
const MATRIX: Record<string, Record<string, CompatCell>> = {
  [FIELD_TYPE.TEXT_SHORT]: {
    [FIELD_TYPE.TEXT_SHORT]: OK,
    [FIELD_TYPE.TEXT_LONG]: OK,
    [FIELD_TYPE.DROPDOWN]: {
      status: 'warning',
      reason: 'ext_core.ii_text_to_dropdown',
    },
    [FIELD_TYPE.DATE]: {
      status: 'warning',
      reason: 'ext_core.ii_text_to_date',
    },
  },

  [FIELD_TYPE.TEXT_LONG]: {
    [FIELD_TYPE.TEXT_LONG]: OK,
    [FIELD_TYPE.TEXT_SHORT]: {
      status: 'warning',
      reason: 'ext_core.ii_long_to_short',
    },
  },

  [FIELD_TYPE.DROPDOWN]: {
    [FIELD_TYPE.DROPDOWN]: OK,
    [FIELD_TYPE.CATEGORY]: {
      status: 'warning',
      reason: 'ext_core.ii_dropdown_to_category',
    },
    [FIELD_TYPE.TEXT_SHORT]: {
      status: 'warning',
      reason: 'ext_core.ii_dropdown_to_text',
    },
  },

  [FIELD_TYPE.CATEGORY]: {
    [FIELD_TYPE.CATEGORY]: OK,
    [FIELD_TYPE.DROPDOWN]: {
      status: 'warning',
      reason: 'ext_core.ii_category_to_dropdown',
    },
    [FIELD_TYPE.TEXT_SHORT]: {
      status: 'warning',
      reason: 'ext_core.ii_category_to_text',
    },
  },

  [FIELD_TYPE.DATE]: {
    [FIELD_TYPE.DATE]: OK,
    [FIELD_TYPE.TEXT_SHORT]: {
      status: 'warning',
      reason: 'ext_core.ii_date_to_text',
    },
  },
}

/**
 * Why each source type without a row in the matrix is refused. The message
 * shows up on the mapping screen, so it needs to say the reason, and not just "não
 * suportado".
 */
// TODO(out-of-scope): USER and USER_GROUP depend on mapping the users and the
// groups of the two installations: a pairing of its own, with its own screen, that
// is outside this round. While it does not exist, both stay `error`.
const SOURCE_BLOCKED_REASON: Record<string, MessageKey> = {
  // The first three are the same reason the mapping screen shows: the
  // text comes from `UNSUPPORTED_REASON`, and not from a literal copy.
  [FIELD_TYPE.RELATIONSHIP]: UNSUPPORTED_REASON.RELATIONSHIP_OUT_OF_SCOPE,
  [FIELD_TYPE.FILE]: UNSUPPORTED_REASON.FILE_OUT_OF_SCOPE,
  [FIELD_TYPE.FIELD_GROUP]: UNSUPPORTED_REASON.FIELD_GROUP_OUT_OF_SCOPE,
  // Differs from `DISPLAY_ONLY` on purpose: here the sentence names the HTML type.
  [FIELD_TYPE.HTML_CONTENT]: 'ext_core.ii_html_blocked',
  [FIELD_TYPE.USER]: 'ext_core.ii_user_blocked',
  [FIELD_TYPE.USER_GROUP]: 'ext_core.ii_group_blocked',
  [FIELD_TYPE.REACTION]: 'ext_core.ii_reaction_blocked',
  [FIELD_TYPE.EVALUATION]: 'ext_core.ii_evaluation_blocked',
}

const DEFAULT_BLOCKED_REASON: MessageKey = 'ext_core.ii_type_blocked'

/**
 * Compatibility matrix between SOURCE field type and TARGET field
 * type.
 *
 * Three states:
 * - `ok` ....... converts without losing anything;
 * - `warning` .. converts, but may lose data (truncate, flatten, lose
 *                hierarchy). The plan goes on, the dry-run shows what changes;
 * - `error` .... blocks the whole plan on validation, not only the row.
 *
 * The default is `error`: a pair nobody declared compatible does not pass. That
 * inverts the risk in favour of the data: forgetting to declare produces a visible
 * refusal, and not a silent and wrong conversion.
 */
@Service()
export default class FieldTypeCompatService {
  check(sourceType: string, targetType: string): CompatVerdict {
    const cell = MATRIX[sourceType]?.[targetType]

    if (cell) return { status: cell.status, reason: cell.reason }

    // A source type the platform does not even try to convert: the specific
    // message is worth more than the generic one.
    const blocked = SOURCE_BLOCKED_REASON[sourceType]
    if (blocked) return { status: 'error', reason: blocked }

    return { status: 'error', reason: DEFAULT_BLOCKED_REASON }
  }

  /** Acceptable target types for a source type, already without the `error` ones. */
  targetsFor(sourceType: string): string[] {
    const row = MATRIX[sourceType]
    if (!row) return []
    return Object.keys(row)
  }
}
