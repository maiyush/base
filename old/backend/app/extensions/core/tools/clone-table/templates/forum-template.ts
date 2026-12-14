import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'

import type { CloneTableDeps } from '../clone-table.types'
import type {
  TableTemplateDescriptor,
  TemplateSeedContext,
} from '../clone-table.types'
import type { TemplateFieldSet } from './template-field.service'

export const FORUM_TEMPLATE: TableTemplateDescriptor = {
  description: 'Forum com canais e mensagens',
  style: TABLE_STYLE.FORUM,
  beforeSave: `
(async () => {
  var canal = field.get('canal') || 'Sem nome';
  var tabela = context.table.name || '';
  var link = context.appUrl + '/tables/' + context.table.slug;

  var membros = field.get('membros') || [];
  var emails = Array.isArray(membros)
    ? membros
  .map(function (m) {
    if (m && typeof m === 'object') return m.email || null;
    if (typeof m === 'string' && m.includes('@')) return m;
    return null;
  })
  .filter(Boolean)
    : [];

  var prevRaw = field.get('membros-notificados') || '[]';
  var prev = [];
  try {
    prev = Array.isArray(prevRaw) ? prevRaw : JSON.parse(prevRaw);
  } catch (e) {
    prev = [];
  }
  var prevSet = new Set(prev.filter(Boolean));
  var newEmails = emails.filter(function (e) { return !prevSet.has(e); });

  if (newEmails.length > 0) {
    var detalhes = {};
    if (tabela) detalhes['Tabela'] = tabela;
    detalhes['Canal'] = canal;
    detalhes['Acessar'] = link;
    await email.sendTemplate(
      newEmails,
      'Você foi adicionado a um canal',
      'Você foi adicionado como membro em um canal do fórum.',
      detalhes
    );
    field.set(
      'membros-notificados',
      JSON.stringify([...prevSet, ...newEmails])
    );
  }
})();
  `.trim(),
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    const createdFields: Field[] = []

    const createField = deps.templateFields.collector(createdFields)

    const channelField = await createField({
      name: 'Canal',
      slug: 'canal',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      widthInForm: 50,
      widthInList: 50,
    })

    const channelDescriptionField = await createField({
      name: 'Descrição',
      slug: 'descricao',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
    })

    const channelPrivacyField = await createField({
      name: 'Privacidade',
      slug: 'privacidade',
      type: FIELD_TYPE.DROPDOWN,
      required: true,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      dropdown: [
        { id: 'publico', label: 'Público', color: '#22c55e' },
        { id: 'privado', label: 'Privado', color: '#ef4444' },
      ],
      widthInForm: 50,
      widthInList: 50,
    })

    const channelMembersField = await createField({
      name: 'Membros',
      slug: 'membros',
      type: FIELD_TYPE.USER,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      showInFilter: true,
    })

    await createField({
      name: 'Membros notificados',
      slug: 'membros-notificados',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const messagesGroupSlug = 'mensagens'

    const messageIdField = await deps.templateFields.groupField({
      name: 'ID',
      slug: 'mensagem-id',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      // Visible in the detail: it is through it that the screen replies and reacts to a
      // message, and hidden it vanished from the response for whoever is not privileged.
      permissions: FieldPresets.permissions(false, false, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageTextField = await deps.templateFields.groupField({
      name: 'Texto',
      slug: 'texto',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.RICH_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageAuthorField = await deps.templateFields.groupField({
      name: 'Autor',
      slug: 'autor',
      type: FIELD_TYPE.USER,
      required: true,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageDateField = await deps.templateFields.groupField({
      name: 'Data',
      slug: 'data',
      type: FIELD_TYPE.DATE,
      required: true,
      format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageAttachmentsField = await deps.templateFields.groupField({
      name: 'Anexos',
      slug: 'anexos',
      type: FIELD_TYPE.FILE,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageMentionsField = await deps.templateFields.groupField({
      name: 'Menções',
      slug: 'mencoes',
      type: FIELD_TYPE.USER,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageMentionEmailsField = await deps.templateFields.groupField({
      name: 'Menções (emails)',
      slug: 'mencoes-emails',
      type: FIELD_TYPE.TEXT_LONG,
      multiple: true,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const messageMentionNotifiedField = await deps.templateFields.groupField({
      name: 'Menções notificadas',
      slug: 'mencoes-notificadas',
      type: FIELD_TYPE.TEXT_LONG,
      multiple: true,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const messageMentionSeenField = await deps.templateFields.groupField({
      name: 'Menções visualizadas',
      slug: 'mencoes-visualizadas',
      type: FIELD_TYPE.USER,
      multiple: true,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const messageReplyField = await deps.templateFields.groupField({
      name: 'Resposta',
      slug: 'resposta',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(false, false, true),
      widthInForm: null,
      widthInList: null,
    })

    const messageReactionsField = await deps.templateFields.groupField({
      name: 'Reações',
      slug: 'reacoes',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const messagesNatives =
      await deps.templateFields.groupNatives(messagesGroupSlug)

    const messagesGroupFields = [
      ...messagesNatives,
      messageIdField,
      messageTextField,
      messageAuthorField,
      messageDateField,
      messageAttachmentsField,
      messageMentionsField,
      messageMentionEmailsField,
      messageMentionNotifiedField,
      messageMentionSeenField,
      messageReplyField,
      messageReactionsField,
    ]

    const messagesGroup = deps.templateFields.group(
      messagesGroupSlug,
      'Mensagens',
      messagesGroupFields,
    )

    const messagesGroupField = await createField({
      name: 'Mensagens',
      slug: messagesGroupSlug,
      type: FIELD_TYPE.FIELD_GROUP,
      multiple: true,
      permissions: FieldPresets.permissions(false, false, true),
      group: { slug: messagesGroupSlug },
    })

    const groups = [messagesGroup]

    const orderList = [
      channelField._id,
      channelDescriptionField._id,
      channelPrivacyField._id,
      channelMembersField._id,
      messagesGroupField._id,
    ]
    const orderForm = [
      channelField._id,
      channelDescriptionField._id,
      channelPrivacyField._id,
      channelMembersField._id,
      messagesGroupField._id,
    ]

    const orderFilter = [
      channelField._id,
      channelPrivacyField._id,
      channelMembersField._id,
    ]
    const orderDetail = orderForm

    return {
      fields: createdFields,
      groups,
      orderList,
      orderForm,
      orderFilter,
      orderDetail,
    }
  },
  async seed(context: TemplateSeedContext): Promise<void> {
    const channelField = context.fields.find((field) => field.slug === 'canal')
    const descriptionField = context.fields.find(
      (field) => field.slug === 'descricao',
    )
    const privacyField = context.fields.find(
      (field) => field.slug === 'privacidade',
    )
    const membersField = context.fields.find(
      (field) => field.slug === 'membros',
    )
    if (channelField) {
      await context.deps.rowService.create({
        table: context.table,
        data: {
          [channelField.slug]: 'Bem-vindos',
          ...(descriptionField && {
            [descriptionField.slug]: 'Canal inicial',
          }),
          // DROPDOWN is a list, as the API stores it: raw text stayed text in Mongo
          // and became a list in Postgres.
          ...(privacyField && {
            [privacyField.slug]: ['publico'],
          }),
          ...(membersField && {
            [membersField.slug]: [],
          }),
          creator: context.payload.actor.id,
        },
      })
    }
  },
}
