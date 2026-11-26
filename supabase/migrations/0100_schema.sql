-- ============================================================
-- 0100_schema.sql — Tabelas centrais (Core + extensões v0.2)
-- Notas Palmares v0.2 — Colégio Palmares
-- ============================================================

-- Tipos enumerados
create type perfil_tipo as enum (
  'administrador', 'professor', 'coordenador_serie',
  'coordenador_area', 'secretaria'
);

create type situacao_matricula as enum (
  'ativo', 'transferido', 'desistente', 'trancado'
);

create type bloco_tipo as enum ('bimestral', 'continuas', 'recuperacao');

create type ajuste_tipo as enum (
  'recuperacao', 'conselho', 'acrescimo', 'bonus'
);

create type operacao_tipo as enum ('INSERT', 'UPDATE', 'DELETE');

-- ============================================================
-- Estrutura acadêmica
-- ============================================================

create table areas (
  id   bigint generated always as identity primary key,
  nome text not null unique,
  ordem int not null default 0
);

create table series (
  id       bigint generated always as identity primary key,
  nome     text not null,
  segmento text not null check (segmento in ('fund1','fund2','em')),
  ordem    int not null default 0,
  unique (nome)
);

create table turmas (
  id         bigint generated always as identity primary key,
  serie_id   bigint not null references series(id),
  nome       text not null,
  ano_letivo int not null default extract(year from current_date),
  ativa      boolean not null default true,
  unique (serie_id, nome, ano_letivo)
);

create table materias (
  id    bigint generated always as identity primary key,
  area_id bigint not null references areas(id),
  nome  text not null,
  ordem int not null default 0,
  ativa boolean not null default true,
  unique (nome)
);

-- Relação série × matéria (grade curricular por ano letivo)
create table grade_curricular (
  id         bigint generated always as identity primary key,
  serie_id   bigint not null references series(id),
  materia_id bigint not null references materias(id),
  ano_letivo int not null default extract(year from current_date),
  ativa      boolean not null default true,
  unique (serie_id, materia_id, ano_letivo)
);

-- Diário = turma × matéria (1 por turma × matéria × ano)
create table diarios (
  id              bigint generated always as identity primary key,
  turma_id        bigint not null references turmas(id),
  materia_id      bigint not null references materias(id),
  ano_letivo      int not null default extract(year from current_date),
  peso_bimestral  numeric(3,2) not null default 0.00,
  peso_continuas  numeric(3,2) not null default 1.00,
  check (peso_bimestral + peso_continuas between 0.99 and 1.01),
  unique (turma_id, materia_id, ano_letivo)
);

-- ============================================================
-- Alunos e matrículas
-- ============================================================

create table alunos (
  id         bigint generated always as identity primary key,
  nome       text not null,
  ra         text unique,                -- Registro do Aluno
  cpf        text unique,                -- CPF (login do portal)
  nascimento date,                       -- Data de nascimento (login do portal)
  created_at timestamptz not null default now()
);

create table matriculas (
  id             bigint generated always as identity primary key,
  aluno_id       bigint not null references alunos(id),
  turma_id       bigint not null references turmas(id),
  ano_letivo     int not null default extract(year from current_date),
  numero         int,                    -- Número na chamada
  situacao       situacao_matricula not null default 'ativo',
  data_situacao  date,
  unique (aluno_id, turma_id, ano_letivo)
);

create index idx_matriculas_turma on matriculas(turma_id, ano_letivo)
  where situacao = 'ativo';

-- ============================================================
-- Usuários (staff) e permissões
-- ============================================================

create table usuarios (
  id     uuid primary key default gen_random_uuid(),
  email  text not null unique,
  nome   text not null,
  perfil perfil_tipo not null,
  ativo  boolean not null default true
);

-- Atribuição professor → diário
create table atribuicoes (
  id         bigint generated always as identity primary key,
  usuario_id uuid not null references usuarios(id),
  diario_id  bigint not null references diarios(id),
  unique (usuario_id, diario_id)
);

-- Coordenador de série
create table coord_series (
  id         bigint generated always as identity primary key,
  usuario_id uuid not null references usuarios(id),
  serie_id   bigint not null references series(id),
  unique (usuario_id, serie_id)
);

-- Coordenador de área
create table coord_areas (
  id         bigint generated always as identity primary key,
  usuario_id uuid not null references usuarios(id),
  area_id    bigint not null references areas(id),
  unique (usuario_id, area_id)
);

-- "Ver como" (admin emula outro perfil) — read-only
create table ver_como (
  id            bigint generated always as identity primary key,
  admin_id      uuid not null references usuarios(id),
  perfil_alvo   perfil_tipo not null,
  referencia_id bigint,                  -- diario_id ou serie_id conforme perfil
  inicio        timestamptz not null default now(),
  fim           timestamptz
);

-- ============================================================
-- Períodos e avaliações
-- ============================================================

create table periodos (
  id         bigint generated always as identity primary key,
  ano_letivo int not null,
  bimestre   int not null check (bimestre between 1 and 4),
  inicio     date,
  fim        date,
  aberto     boolean not null default false,
  unique (ano_letivo, bimestre)
);

-- Pacotes de avaliação (B1-B4, C1-C6, R1-R4)
create table pacotes (
  id         bigint generated always as identity primary key,
  diario_id  bigint not null references diarios(id),
  bimestre   int not null check (bimestre between 1 and 4),
  bloco      bloco_tipo not null,
  codigo     text not null,
  descricao  text,
  percentual numeric(5,2) not null default 0 check (percentual >= 0 and percentual <= 100)
);

create index idx_pacotes_diario on pacotes(diario_id, bimestre);

-- Avaliações individuais
create table avaliacoes (
  id        bigint generated always as identity primary key,
  diario_id bigint not null references diarios(id),
  bimestre  int not null check (bimestre between 1 and 4),
  pacote_id bigint not null references pacotes(id),
  nome      text not null,
  data      date,
  peso      int not null default 1 check (peso between 0 and 9),
  ordem     int not null default 0
);

create index idx_avaliacoes_diario on avaliacoes(diario_id, bimestre);

-- Notas (1 por avaliação × matrícula)
create table notas (
  id            bigint generated always as identity primary key,
  avaliacao_id  bigint not null references avaliacoes(id),
  matricula_id  bigint not null references matriculas(id),
  valor         numeric(5,1) check (valor is null or (valor >= 0 and valor <= 100)),
  updated_at    timestamptz not null default now(),
  unique (avaliacao_id, matricula_id)
);

create index idx_notas_matricula on notas(matricula_id);

-- Ajustes (recuperação, conselho, acréscimo, bônus)
create table ajustes (
  id             bigint generated always as identity primary key,
  matricula_id   bigint not null references matriculas(id),
  diario_id      bigint not null references diarios(id),
  bimestre       int not null check (bimestre between 1 and 4),
  tipo           ajuste_tipo not null,
  valor          numeric(5,1) not null,
  justificativa  text,
  autor_id       uuid not null references usuarios(id),
  created_at     timestamptz not null default now()
);

create index idx_ajustes_matricula on ajustes(matricula_id, diario_id, bimestre);

-- ============================================================
-- Auditoria (append-only — sem UPDATE/DELETE)
-- ============================================================

create table auditoria (
  id           bigint generated always as identity primary key,
  tabela       text not null,
  registro_id  text not null,
  operacao     operacao_tipo not null,
  dados_antes  jsonb,
  dados_depois jsonb,
  usuario_id   uuid references usuarios(id),
  ip           inet,
  created_at   timestamptz not null default now()
);

create index idx_auditoria_tabela on auditoria(tabela, registro_id);
create index idx_auditoria_data on auditoria(created_at);

-- ============================================================
-- Importação (registro de importações de dados)
-- ============================================================

create table importacoes (
  id          bigint generated always as identity primary key,
  tipo        text not null,
  detalhes    jsonb,
  total       int,
  importados  int,
  rejeitados  int,
  erros       jsonb,
  usuario_id  uuid references usuarios(id),
  created_at  timestamptz not null default now()
);
