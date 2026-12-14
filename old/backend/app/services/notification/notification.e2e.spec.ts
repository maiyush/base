import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { I18nText } from '#core/i18n'
import { TenantScope } from '#core/tenant-scope'
import NotificationService from '#services/notification/notification.service'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('a notification does not reach an account that is not a member of the environment', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const notification =
      getInstanceByToken<NotificationService>(NotificationService)

    const created = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        notification.notify({
          userIds: [alpha.member.user._id, beta.member.user._id],
          type: NOTIFICATION_TYPE.GENERIC,
          title: I18nText.untranslated('Aviso de Alpha'),
        }),
    )

    const recipients = created.map((item) => item.userId)
    expect(recipients).toContain(alpha.member.user._id)
    expect(recipients).not.toContain(beta.member.user._id)
  })
})
