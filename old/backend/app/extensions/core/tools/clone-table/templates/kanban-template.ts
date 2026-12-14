import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'

import type { CloneTableDeps } from '../clone-table.types'
import type { TableTemplateDescriptor } from '../clone-table.types'
import type { TemplateFieldSet } from './template-field.service'

export const KANBAN_TEMPLATE: TableTemplateDescriptor = {
  description: 'Kanban de tarefas',
  style: TABLE_STYLE.KANBAN,
  beforeSave: `
(async () => {
  var prev = context.previous || null;

  // Sem "antes" não há o que comparar (ex.: criação). Não envia nada,
  // evitando reenviar e-mail em todo save.
  if (!prev) return;

  var titulo = field.get('titulo') || 'Sem título';
  var lista = String(field.get('lista') || '');
  var listaLabel = field.getLabel('lista') || '';
  var rowId = field.get('_id') || '';
  var link = rowId
    ? context.appUrl + '/tables/' + context.table.slug + '/row/' + rowId
    : '';
  var tabela = context.table.name || '';

  var detalhes = {};
  if (tabela) detalhes['Tabela'] = tabela;
  detalhes['Tarefa'] = titulo;
  detalhes['Status'] = listaLabel || '-';
  if (link) detalhes['Acessar'] = link;

  function idsDe(valor) {
    if (!Array.isArray(valor)) valor = valor ? [valor] : [];
    return valor
      .map(function (m) {
  if (m && typeof m === 'object') return String(m._id || m.id || '');
  return String(m || '');
      })
      .filter(Boolean);
  }

  var membrosNow = field.get('membros') || [];
  if (!Array.isArray(membrosNow)) membrosNow = [membrosNow];

  var creator = field.get('creator');
  var creatorEmail = '';
  if (creator && typeof creator === 'object' && creator.email)
    creatorEmail = creator.email;
  else if (typeof creator === 'string' && creator.includes('@'))
    creatorEmail = creator;

  var todosEmails = membrosNow
    .map(function (m) {
      if (m && typeof m === 'object') return m.email || null;
      if (typeof m === 'string' && m.includes('@')) return m;
      return null;
    })
    .filter(Boolean);
  var destinatarios = Array.from(
    new Set(todosEmails.concat(creatorEmail ? [creatorEmail] : []))
  );

  // 1) MEMBRO ADICIONADO: só quem entrou agora
  var antesSet = new Set(idsDe(prev['membros']));
  var emailsNovos = membrosNow
    .filter(function (m) {
      return m && typeof m === 'object' && m._id && !antesSet.has(String(m._id));
    })
    .map(function (m) { return m.email; })
    .filter(Boolean);
  if (emailsNovos.length > 0) {
    await email.sendTemplate(
      emailsNovos,
      'Atualização em tarefa: ' + titulo,
      'Você foi adicionado como membro de uma tarefa no Kanban.',
      detalhes
    );
  }

  // 2) LISTA ALTERADA
  var listaAntes = String(prev['lista'] || '');
  if (lista && lista !== listaAntes && destinatarios.length > 0) {
    var detalhesStatus = {};
    if (tabela) detalhesStatus['Tabela'] = tabela;
    detalhesStatus['Tarefa'] = titulo;
    detalhesStatus['De'] = field.getLabel('lista', listaAntes);
    detalhesStatus['Para'] = listaLabel;
    if (link) detalhesStatus['Acessar'] = link;
    await email.sendTemplate(
      destinatarios,
      'Status alterado: ' + titulo,
      'O status da tarefa foi alterado.',
      detalhesStatus
    );
  }

  // 3) CONCLUÍDA (cruzou para 100%)
  var progressoNow = Number(field.get('porcentagem-concluida') || 0);
  var progressoAntes = Number(prev['porcentagem-concluida'] || 0);
  if (progressoNow >= 100 && progressoAntes < 100 && destinatarios.length > 0) {
    var detalhesConc = {};
    if (tabela) detalhesConc['Tabela'] = tabela;
    detalhesConc['Tarefa'] = titulo;
    detalhesConc['Progresso'] = '100%';
    if (link) detalhesConc['Acessar'] = link;
    await email.sendTemplate(
      destinatarios,
      'Tarefa concluída: ' + titulo,
      'A tarefa atingiu 100% de progresso.',
      detalhesConc
    );
  }

  // Menção @usuario -> serviço nativo do Kanban (não aqui).
})();
  `.trim(),
  async buildFields(deps: CloneTableDeps): Promise<TemplateFieldSet> {
    const createdFields: Field[] = []

    const createField = deps.templateFields.collector(createdFields)

    const titleField = await createField({
      name: 'Título',
      slug: 'titulo',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      widthInForm: null,
      widthInList: null,
    })

    const descriptionField = await createField({
      name: 'Descrição',
      slug: 'descricao',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.RICH_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const membersField = await createField({
      name: 'Membros',
      slug: 'membros',
      type: FIELD_TYPE.USER,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      showInFilter: true,
      widthInForm: null,
      widthInList: null,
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

    await createField({
      name: 'Conclusão notificada',
      slug: 'concluido-notificado',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    await createField({
      name: 'Status anterior',
      slug: 'status-anterior',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const dueDateField = await createField({
      name: 'Data de vencimento',
      slug: 'data-de-vencimento',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      widthInForm: null,
      widthInList: null,
    })

    const startDateField = await createField({
      name: 'Data de início',
      slug: 'data-de-inicio',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      widthInForm: null,
      widthInList: null,
    })

    const progressField = await createField({
      name: 'Porcentagem concluída',
      slug: 'porcentagem-concluida',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.DECIMAL,
      permissions: FieldPresets.permissions(true, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const listField = await createField({
      name: 'Lista',
      slug: 'lista',
      type: FIELD_TYPE.DROPDOWN,
      required: true,
      permissions: FieldPresets.permissions(true, true, true),
      showInFilter: true,
      // Unlocked: the options are the board columns, and the board creates,
      // renames, colours and reorders lists. Locked, every PUT comes back 403.
      locked: false,
      dropdown: [
        { id: 'todo', label: 'A Fazer', color: '#ef4444' },
        { id: 'doing', label: 'Fazendo', color: '#f59e0b' },
        { id: 'done', label: 'Feito', color: '#22c55e' },
      ],
      widthInForm: null,
      widthInList: null,
    })

    const attachmentsGroupSlug = 'anexos'
    const tasksGroupSlug = 'tarefas'
    const commentsGroupSlug = 'comentarios'

    const attachmentFileField = await deps.templateFields.groupField({
      name: 'Arquivos',
      slug: 'arquivos',
      type: FIELD_TYPE.FILE,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const taskTitleField = await deps.templateFields.groupField({
      name: 'Título',
      slug: 'titulo',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const taskDoneField = await deps.templateFields.groupField({
      name: 'Realizado',
      slug: 'realizado',
      type: FIELD_TYPE.DROPDOWN,
      permissions: FieldPresets.permissions(false, true, true),
      dropdown: [
        { id: 'sim', label: 'Sim', color: '#22c55e' },
        { id: 'nao', label: 'Não', color: '#ef4444' },
      ],
      widthInForm: null,
      widthInList: null,
    })

    const commentTextField = await deps.templateFields.groupField({
      name: 'Comentário',
      slug: 'comentario',
      type: FIELD_TYPE.TEXT_LONG,
      required: true,
      format: FIELD_FORMAT.RICH_TEXT,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const commentMentionsField = await deps.templateFields.groupField({
      name: 'Menções',
      slug: 'mencoes',
      type: FIELD_TYPE.USER,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const commentMentionNotifiedField = await deps.templateFields.groupField({
      name: 'Menções notificadas',
      slug: 'mencoes-notificadas',
      type: FIELD_TYPE.TEXT_LONG,
      format: FIELD_FORMAT.PLAIN_TEXT,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const commentAuthorField = await deps.templateFields.groupField({
      name: 'Autor',
      slug: 'autor',
      type: FIELD_TYPE.USER,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const commentDateField = await deps.templateFields.groupField({
      name: 'Data',
      slug: 'data',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
      permissions: FieldPresets.permissions(false, true, true),
      widthInForm: null,
      widthInList: null,
    })

    const attachmentAuthorField = await deps.templateFields.groupField({
      name: 'Autor',
      slug: 'autor',
      type: FIELD_TYPE.USER,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const attachmentDateField = await deps.templateFields.groupField({
      name: 'Data',
      slug: 'data',
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
      permissions: FieldPresets.permissions(false, false, false),
      widthInForm: null,
      widthInList: null,
    })

    const attachmentsNatives =
      await deps.templateFields.groupNatives(attachmentsGroupSlug)
    const tasksNatives = await deps.templateFields.groupNatives(tasksGroupSlug)
    const commentsNatives =
      await deps.templateFields.groupNatives(commentsGroupSlug)

    const attachmentsGroupFields = [
      ...attachmentsNatives,
      attachmentFileField,
      attachmentAuthorField,
      attachmentDateField,
    ]
    const tasksGroupFields = [...tasksNatives, taskTitleField, taskDoneField]
    const commentsGroupFields = [
      ...commentsNatives,
      commentTextField,
      commentAuthorField,
      commentDateField,
      commentMentionsField,
      commentMentionNotifiedField,
    ]

    const attachmentsGroup = deps.templateFields.group(
      attachmentsGroupSlug,
      'Anexos',
      attachmentsGroupFields,
    )

    const tasksGroup = deps.templateFields.group(
      tasksGroupSlug,
      'Tarefas',
      tasksGroupFields,
    )

    const commentsGroup = deps.templateFields.group(
      commentsGroupSlug,
      'Comentários',
      commentsGroupFields,
    )

    const attachmentsGroupField = await createField({
      name: 'Anexos',
      slug: attachmentsGroupSlug,
      type: FIELD_TYPE.FIELD_GROUP,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      group: { slug: attachmentsGroupSlug },
      widthInForm: null,
      widthInList: null,
    })

    const tasksGroupField = await createField({
      name: 'Tarefas',
      slug: tasksGroupSlug,
      type: FIELD_TYPE.FIELD_GROUP,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      group: { slug: tasksGroupSlug },
      widthInForm: null,
      widthInList: null,
    })

    const commentsGroupField = await createField({
      name: 'Comentários',
      slug: commentsGroupSlug,
      type: FIELD_TYPE.FIELD_GROUP,
      multiple: true,
      permissions: FieldPresets.permissions(false, true, true),
      group: { slug: commentsGroupSlug },
      widthInForm: null,
      widthInList: null,
    })

    const groups = [attachmentsGroup, tasksGroup, commentsGroup]

    const orderList = [
      titleField._id,
      listField._id,
      progressField._id,
      startDateField._id,
      dueDateField._id,
      membersField._id,
      attachmentsGroupField._id,
      tasksGroupField._id,
      commentsGroupField._id,
      descriptionField._id,
    ]

    const orderForm = [
      titleField._id,
      descriptionField._id,
      listField._id,
      membersField._id,
      startDateField._id,
      dueDateField._id,
      progressField._id,
      attachmentsGroupField._id,
      tasksGroupField._id,
      commentsGroupField._id,
    ]

    const orderFilter = [
      titleField._id,
      listField._id,
      membersField._id,
      startDateField._id,
      dueDateField._id,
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
}
