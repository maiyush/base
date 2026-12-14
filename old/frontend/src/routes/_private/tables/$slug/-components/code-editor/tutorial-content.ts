import { m } from '#/paraglide/messages.js'

/** Text read on the fly, in the current language (`i18n.md` §2). */
type Text = () => string

export type HookType = 'onLoad' | 'beforeSave' | 'afterSave'

export type TutorialSection = {
  readonly title: Text
  readonly description: Text
  readonly examples: ReadonlyArray<{
    readonly title: Text
    readonly code: string
    readonly description: Text
  }>
}

export type TutorialContent = {
  readonly title: Text
  readonly subtitle: Text
  readonly sections: ReadonlyArray<TutorialSection>
}

/** The examples of each script moment (tutorial "Exemplos" tab). */
export const TUTORIALS: Record<HookType, TutorialContent> = {
  onLoad: {
    title: m.tables_tutorial_on_load_title,
    subtitle: m.tables_tutorial_on_load_subtitle,
    sections: [
      {
        title: m.tables_tutorial_when_runs,
        description: m.tables_tutorial_on_load_description,
        examples: [
          {
            title: m.tables_tutorial_on_load_age_title,
            code: `(async () => {
  const nascimento = field.get('data-nascimento');
  if (nascimento) {
    const hoje = utils.today();
    const nasc = new Date(nascimento);
    let idade = hoje.getFullYear() - nasc.getFullYear();
    const m = hoje.getMonth() - nasc.getMonth();
    if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
      idade--;
    }
    field.set('idade', idade);
  }
})();`,
            description: m.tables_tutorial_on_load_age_description,
          },
          {
            title: m.tables_tutorial_on_load_full_name_title,
            code: `(async () => {
  const nome = field.get('nome') || '';
  const sobrenome = field.get('sobrenome') || '';
  field.set('nome-completo', \`\${nome} \${sobrenome}\`.trim());
})();`,
            description: m.tables_tutorial_on_load_full_name_description,
          },
        ],
      },
    ],
  },

  beforeSave: {
    title: m.tables_tutorial_before_save_title,
    subtitle: m.tables_tutorial_before_save_subtitle,
    sections: [
      {
        title: m.tables_tutorial_when_runs,
        description: m.tables_tutorial_before_save_description,
        examples: [
          {
            title: m.tables_tutorial_before_save_email_title,
            code: `(async () => {
  const email = field.get('email');
  if (!email || !email.includes('@')) {
    throw new Error('E-mail invalido ou nao preenchido');
  }
})();`,
            description: m.tables_tutorial_before_save_email_description,
          },
          {
            title: m.tables_tutorial_before_save_total_title,
            code: `(async () => {
  const quantidade = Number(field.get('quantidade')) || 0;
  const precoUnitario = Number(field.get('preco-unitario')) || 0;
  const desconto = Number(field.get('desconto')) || 0;

  const subtotal = quantidade * precoUnitario;
  const total = subtotal - (subtotal * desconto / 100);

  field.set('total', total.toFixed(2));
})();`,
            description: m.tables_tutorial_before_save_total_description,
          },
          {
            title: m.tables_tutorial_before_save_code_title,
            code: `(async () => {
  if (context.isNew) {
    const codigo = 'PED-' + utils.uuid().substring(0, 8).toUpperCase();
    field.set('codigo', codigo);
  }
})();`,
            description: m.tables_tutorial_before_save_code_description,
          },
          {
            title: m.tables_tutorial_before_save_dates_title,
            code: `(async () => {
  field.set('data-atualizacao', utils.now());

  if (context.isNew) {
    field.set('data-criacao', utils.now());
  }
})();`,
            description: m.tables_tutorial_before_save_dates_description,
          },
        ],
      },
    ],
  },

  afterSave: {
    title: m.tables_tutorial_after_save_title,
    subtitle: m.tables_tutorial_after_save_subtitle,
    sections: [
      {
        title: m.tables_tutorial_when_runs,
        description: m.tables_tutorial_after_save_description,
        examples: [
          {
            title: m.tables_tutorial_after_save_confirmation_title,
            code: `(async () => {
  const emailCliente = field.get('email');
  const nome = field.get('nome');
  const codigo = field.get('codigo');

  if (context.isNew && emailCliente) {
    await email.sendTemplate(
      [emailCliente],
      'Pedido Recebido',
      \`Ola \${nome}, seu pedido \${codigo} foi recebido com sucesso!\`
    );
  }
})();`,
            description: m.tables_tutorial_after_save_confirmation_description,
          },
          {
            title: m.tables_tutorial_after_save_notify_title,
            code: `(async () => {
  const valor = Number(field.get('valor')) || 0;

  if (valor > 10000) {
    await email.send(
      ['admin@empresa.com'],
      'Pedido de Alto Valor',
      \`Um pedido de R$ \${valor.toFixed(2)} foi criado e requer atencao.\`
    );
  }
})();`,
            description: m.tables_tutorial_after_save_notify_description,
          },
          {
            title: m.tables_tutorial_after_save_audit_title,
            code: `(async () => {
  const action = context.isNew ? 'criou' : 'editou';
  console.log(\`Usuario \${context.userId} \${action} registro em \${utils.now()}\`);
})();`,
            description: m.tables_tutorial_after_save_audit_description,
          },
        ],
      },
    ],
  },
}

/** The general sandbox API reference (tutorial "API" tab). */
export const API_DOCUMENTATION: ReadonlyArray<TutorialSection> = [
  {
    title: m.tables_tutorial_api_field_title,
    description: m.tables_tutorial_api_field_description,
    examples: [
      {
        title: () => 'field.get(slug)',
        code: `(async () => {
  // Obtem o valor de um campo
  const titulo = field.get('titulo');
  const dataNasc = field.get('data-nascimento');
  console.log(titulo, dataNasc);
})();`,
        description: m.tables_tutorial_api_field_get_description,
      },
      {
        title: () => 'field.set(slug, value)',
        code: `(async () => {
  // Define o valor de um campo
  field.set('total', 150.75);
  field.set('status', 'aprovado');
  field.set('data-vencimento', utils.now());
})();`,
        description: m.tables_tutorial_api_field_set_description,
      },
      {
        title: () => 'field.getAll()',
        code: `(async () => {
  // Obtem todos os campos
  const campos = field.getAll();
  console.log(campos);
})();`,
        description: m.tables_tutorial_api_field_get_all_description,
      },
    ],
  },
  {
    title: m.tables_tutorial_api_context_title,
    description: m.tables_tutorial_api_context_description,
    examples: [
      {
        title: m.tables_tutorial_api_context_properties_title,
        code: `(async () => {
  // Verificar se e novo registro
  if (context.isNew) {
    // Logica para novos registros
  }

  // Verificar acao do usuario
  // 'novo_registro' | 'editar_registro' | 'excluir_registro' | 'carregamento_formulario'
  if (context.action === 'editar_registro') {
    // Logica para edicao
  }

  // Momento de execucao
  // 'carregamento_formulario' | 'antes_salvar' | 'depois_salvar'
  console.log(context.moment);

  // ID do usuario e tabela
  console.log(context.userId);
  console.log(context.table._id);
})();`,
        description: m.tables_tutorial_api_context_properties_description,
      },
      {
        title: m.tables_tutorial_api_context_table_title,
        code: `(async () => {
  // Nome da tabela
  console.log('Tabela:', context.table.name);

  // Usar slug da tabela para gerar codigo
  const prefixo = context.table.slug.toUpperCase();
  field.set('codigo', prefixo + '-' + utils.uuid().substring(0, 8));

  // ID da tabela
  console.log('ID:', context.table._id);
})();`,
        description: m.tables_tutorial_api_context_table_description,
      },
    ],
  },
  {
    title: m.tables_tutorial_api_email_title,
    description: m.tables_tutorial_api_email_description,
    examples: [
      {
        title: () => 'email.send()',
        code: `(async () => {
  // Enviar e-mail simples
  const resultado = await email.send(
    ['destinatario@email.com', 'outro@email.com'],
    'Assunto do E-mail',
    'Corpo do e-mail em texto ou HTML'
  );

  if (resultado.success) {
    console.log('E-mail enviado para', resultado.recipients, 'destinatarios');
  }
})();`,
        description: m.tables_tutorial_api_email_send_description,
      },
      {
        title: () => 'email.sendTemplate()',
        code: `(async () => {
  // Enviar e-mail com template
  await email.sendTemplate(
    ['cliente@email.com'],
    'Bem-vindo!',
    'Sua conta foi criada com sucesso.',
    { nome: 'Joao', codigo: '12345' }
  );
})();`,
        description: m.tables_tutorial_api_email_template_description,
      },
    ],
  },
  {
    title: m.tables_tutorial_api_utils_title,
    description: m.tables_tutorial_api_utils_description,
    examples: [
      {
        title: m.tables_tutorial_api_utils_dates_title,
        code: `(async () => {
  // Data de hoje (meia-noite)
  const hoje = utils.today();

  // Data/hora atual
  const agora = utils.now();

  // Formatar data
  const formatada = utils.formatDate(agora, 'dd/MM/yyyy HH:mm');
  console.log(formatada);
})();`,
        description: m.tables_tutorial_api_utils_dates_description,
      },
      {
        title: m.tables_tutorial_api_utils_crypto_title,
        code: `(async () => {
  // Gerar hash SHA256
  const hash = utils.sha256('texto para hash');

  // Gerar UUID unico
  const id = utils.uuid();
  console.log(hash, id);
})();`,
        description: m.tables_tutorial_api_utils_crypto_description,
      },
    ],
  },
]
