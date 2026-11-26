-- ============================================================
-- 0200_secretaria.sql — Módulo Secretaria
-- Dados pessoais, responsáveis, endereço, contatos de emergência
-- Calendário letivo e quadro de aulas
-- ============================================================

-- ============================================================
-- Dados pessoais do aluno (extensão da tabela alunos)
-- Saúde NÃO entra: ficha de saúde segue outro caminho
-- ============================================================

create table alunos_dados (
  id              bigint generated always as identity primary key,
  aluno_id        bigint not null unique references alunos(id),

  -- Identificação
  nome_social     text,
  sexo            text check (sexo in ('M','F','outro')),
  nacionalidade   text default 'Brasileira',
  naturalidade    text,                    -- cidade de nascimento
  uf_nascimento   text,

  -- Documentos
  rg              text,
  rg_orgao        text,
  rg_uf           text,
  certidao_tipo   text check (certidao_tipo in ('nascimento','casamento')),
  certidao_numero text,
  certidao_livro  text,
  certidao_folha  text,

  -- Origem / Censo
  cor_raca        text check (cor_raca in (
    'branca','preta','parda','amarela','indigena','nao_declarada'
  )),
  escola_anterior text,
  cidade_anterior text,
  uf_anterior     text,

  -- Endereço
  cep             text,
  logradouro      text,
  numero          text,
  complemento     text,
  bairro          text,
  cidade          text,
  uf              text check (uf is null or length(uf) = 2),

  -- Autorizações LGPD
  lgpd_imagem         boolean default false,
  lgpd_dados_terceiro boolean default false,
  lgpd_aceite_data    date,

  updated_at timestamptz not null default now()
);

-- ============================================================
-- Responsáveis (pais/mães/tutores)
-- ============================================================

create table responsaveis (
  id          bigint generated always as identity primary key,
  aluno_id    bigint not null references alunos(id),
  nome        text not null,
  parentesco  text not null,              -- pai, mãe, avó, tio, tutor legal, etc.
  cpf         text,
  rg          text,
  email       text,
  telefone    text,
  celular     text,
  profissao   text,
  local_trabalho text,
  responsavel_financeiro boolean not null default false,
  responsavel_pedagogico boolean not null default false,
  detém_guarda boolean not null default false,
  ordem       int not null default 1,     -- 1 = responsável principal
  created_at  timestamptz not null default now()
);

create index idx_responsaveis_aluno on responsaveis(aluno_id);

-- ============================================================
-- Contatos de emergência
-- ============================================================

create table contatos_emergencia (
  id         bigint generated always as identity primary key,
  aluno_id   bigint not null references alunos(id),
  nome       text not null,
  parentesco text,
  telefone   text not null,
  celular    text,
  ordem      int not null default 1,
  created_at timestamptz not null default now()
);

create index idx_contatos_emergencia_aluno on contatos_emergencia(aluno_id);

-- ============================================================
-- Guarda e segurança (quem pode retirar o aluno)
-- ============================================================

create table autorizados_retirada (
  id         bigint generated always as identity primary key,
  aluno_id   bigint not null references alunos(id),
  nome       text not null,
  parentesco text,
  documento  text,                        -- RG ou CPF
  observacao text,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Calendário letivo (definido pela Secretaria por ano)
-- ============================================================

create table calendario_letivo (
  id         bigint generated always as identity primary key,
  ano_letivo int not null,
  data       date not null,
  tipo       text not null check (tipo in (
    'aula', 'feriado', 'recesso', 'reuniao', 'conselho',
    'prova', 'evento', 'compensacao'
  )),
  descricao  text,
  unique (ano_letivo, data)
);

create index idx_calendario_ano on calendario_letivo(ano_letivo, data);

-- ============================================================
-- Quadro de aulas (grade horária por turma)
-- ============================================================

create table quadro_aulas (
  id          bigint generated always as identity primary key,
  turma_id    bigint not null references turmas(id),
  dia_semana  int not null check (dia_semana between 1 and 5), -- 1=seg, 5=sex
  horario     int not null check (horario >= 1),               -- 1ª aula, 2ª, ...
  diario_id   bigint not null references diarios(id),
  ano_letivo  int not null default extract(year from current_date),
  unique (turma_id, dia_semana, horario, ano_letivo)
);

create index idx_quadro_turma on quadro_aulas(turma_id, ano_letivo);

-- ============================================================
-- Histórico escolar (séries/anos anteriores — opcional, v futura)
-- ============================================================

create table historico_escolar (
  id            bigint generated always as identity primary key,
  aluno_id      bigint not null references alunos(id),
  ano_letivo    int not null,
  serie         text not null,
  escola        text,
  resultado     text check (resultado in ('aprovado','reprovado','transferido','em_curso')),
  observacao    text,
  created_at    timestamptz not null default now()
);

create index idx_historico_aluno on historico_escolar(aluno_id, ano_letivo);
