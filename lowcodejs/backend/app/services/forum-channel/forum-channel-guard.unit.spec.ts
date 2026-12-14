/// <reference types="vite/client" />
import { FIELD_TYPE, TABLE_STYLE } from '@lowcodejs/shared'
import type { Row, Table } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import { fromContainer } from '#tests/di-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

/**
 * The private channel rule had a single implementation, and it lived on the
 * **write** path. `GET /tables/:slug/rows/paginated` returned each
 * whole channel — `privacidade`, `membros` and the `mensagens` group — and the client
 * merely drew a padlock on top.
 *
 * The rule now exists in both forms, in the same service: `allowsUser` (per
 * row, in the detail and on write) and `listQuery` (Mongo fragment, in the listing).
 * The spec is about both agreeing — if they diverge, the leak comes back through the
 * listing without anyone noticing.
 */

const MESSAGES = FieldFactory.makeFieldGroupField('mensagens')
const MEMBERS = FieldFactory.makeUserField({ slug: 'membros' })
const PRIVACY = FieldFactory.makeDropdownField([], { slug: 'privacidade' })

function forumTable(style: Table['style']): Table {
  return TableFactory.makeTable({ style, fields: [MESSAGES, MEMBERS, PRIVACY] })
}

function makeChannel(privacy: string, members: string[], creator: string): Row {
  return makeRow({
    _id: 'canal-1',
    creator,
    privacidade: privacy,
    membros: members,
  })
}

describe('forum > a private channel also cuts the read', () => {
  // The real graph, through the same production registry (`di-registry`).
  const service = fromContainer<ForumChannelService>(ForumChannelService)
  const table = forumTable(TABLE_STYLE.FORUM)

  it('only resolves config on a FORUM table', () => {
    expect(service().resolveConfig(table)).not.toBeNull()
    expect(service().resolveConfig(forumTable(TABLE_STYLE.LIST))).toBeNull()
  })

  it('resolves the three channel signals', () => {
    const config = service().resolveConfig(table)

    expect(config?.messagesField.type).toBe(FIELD_TYPE.FIELD_GROUP)
    expect(config?.channelMembersSlug).toBe('membros')
    expect(config?.channelPrivacySlug).toBe('privacidade')
  })

  it('creator, open channel and member pass; a stranger does not', () => {
    const config = service().resolveConfig(table)
    if (!config) throw new Error('config esperada')

    const privado = makeChannel('privado', ['membro-1'], 'dono-1')
    const aberto = makeChannel('publico', [], 'dono-1')

    expect(service().allowsUser(privado, config, 'dono-1')).toBe(true)
    expect(service().allowsUser(privado, config, 'membro-1')).toBe(true)
    expect(service().allowsUser(privado, config, 'estranho')).toBe(false)
    expect(service().allowsUser(privado, config, undefined)).toBe(false)
    expect(service().allowsUser(aberto, config, 'estranho')).toBe(true)
  })

  it('listQuery escapes through the same three doors as allowsUser', () => {
    const config = service().resolveConfig(table)
    if (!config) throw new Error('config esperada')

    const query = service().listQuery(config, 'membro-1')

    expect(query).toEqual({
      $or: [
        { creator: 'membro-1' },
        { privacidade: { $not: /^\s*privado\s*$/i } },
        { membros: 'membro-1' },
      ],
    })
  })

  it('a visitor only gets through the non-private channel', () => {
    const config = service().resolveConfig(table)
    if (!config) throw new Error('config esperada')

    expect(service().listQuery(config, undefined)).toEqual({
      $or: [{ privacidade: { $not: /^\s*privado\s*$/i } }],
    })
  })

  it('without a privacy field, `membros` closes the channel — and the visitor sees none', () => {
    const withoutPrivacy = TableFactory.makeTable({
      style: TABLE_STYLE.FORUM,
      fields: [MESSAGES, MEMBERS],
    })

    const config = service().resolveConfig(withoutPrivacy)
    if (!config) throw new Error('config esperada')

    const canal = makeChannel('', ['membro-1'], 'dono-1')

    expect(service().allowsUser(canal, config, 'estranho')).toBe(false)
    expect(service().allowsUser(canal, config, 'membro-1')).toBe(true)
    // `$or: []` is an error in Mongo, and "no fragment" would open everything.
    expect(service().listQuery(config, undefined)).toEqual({
      _id: { $in: [] },
    })
  })

  it('a table without a channel field gets no fragment at all', () => {
    const withoutChannel = TableFactory.makeTable({
      style: TABLE_STYLE.FORUM,
      fields: [MESSAGES],
    })

    const config = service().resolveConfig(withoutChannel)
    if (!config) throw new Error('config esperada')

    expect(service().listQuery(config, 'qualquer')).toBeNull()
  })
})
