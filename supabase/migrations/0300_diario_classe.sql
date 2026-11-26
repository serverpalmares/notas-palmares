-- ============================================================
-- 0300_diario_classe.sql — Módulo Diário de Classe
-- Aulas, frequência e registro de conteúdo
-- ============================================================

-- ============================================================
-- Aulas (geradas automaticamente do calendário + quadro)
-- ============================================================

create table aulas (
  id          bigint generated always as identity primary key,
  diario_id   bigint not null references diarios(id),
  data        date not null,
  horario     int not null,               -- número da aula no dia
  bimestre    int not null check (bimestre between 1 and 4),
  status      text not null default 'prevista' check (status in (
    'prevista', 'realizada', 'cancelada', 'reposicao'
  )),
  created_at  timestamptz not null default now()
);

create index idx_aulas_diario on aulas(diario_id, data);
create index idx_aulas_data on aulas(data, diario_id);

-- ============================================================
-- Frequência (1 registro por aula × matrícula)
-- Todos presentes por padrão; professor marca as faltas
-- ============================================================

create type presenca_tipo as enum ('P', 'F', 'FJ', 'A');
-- P = Presente, F = Falta, FJ = Falta Justificada, A = Abonada

create table frequencia (
  id            bigint generated always as identity primary key,
  aula_id       bigint not null references aulas(id),
  matricula_id  bigint not null references matriculas(id),
  presenca      presenca_tipo not null default 'P',
  observacao    text,
  registrado_por uuid references usuarios(id),
  updated_at    timestamptz not null default now(),
  unique (aula_id, matricula_id)
);

create index idx_frequencia_matricula on frequencia(matricula_id);
create index idx_frequencia_aula on frequencia(aula_id);

-- ============================================================
-- Registro da aula (conteúdo, atividades, observações)
-- ============================================================

create table registro_aula (
  id                bigint generated always as identity primary key,
  aula_id           bigint not null unique references aulas(id),
  conteudo          text,                 -- Conteúdo ministrado
  conteudo_previsto text,                 -- Conteúdo planejado (opcional)
  atividades        text,                 -- Atividades realizadas
  tarefa            text,                 -- Tarefa de casa
  observacoes       text,                 -- Observações gerais
  professor_id      uuid references usuarios(id),
  updated_at        timestamptz not null default now()
);

-- ============================================================
-- Ocorrências em aula (comportamento, incidentes)
-- ============================================================

create table ocorrencias_aula (
  id            bigint generated always as identity primary key,
  aula_id       bigint not null references aulas(id),
  matricula_id  bigint not null references matriculas(id),
  tipo          text not null check (tipo in (
    'comportamento', 'participacao', 'atencao', 'outro'
  )),
  descricao     text not null,
  gravidade     text check (gravidade in ('leve','media','grave')),
  registrado_por uuid references usuarios(id),
  created_at    timestamptz not null default now()
);

create index idx_ocorrencias_matricula on ocorrencias_aula(matricula_id);

-- ============================================================
-- View: Resumo de frequência por matrícula × diário × bimestre
-- ============================================================

create or replace view vw_frequencia_resumo as
select
  f.matricula_id,
  a.diario_id,
  a.bimestre,
  count(*) filter (where a.status = 'realizada') as total_aulas,
  count(*) filter (where f.presenca = 'P' and a.status = 'realizada') as presencas,
  count(*) filter (where f.presenca = 'F' and a.status = 'realizada') as faltas,
  count(*) filter (where f.presenca = 'FJ' and a.status = 'realizada') as faltas_justificadas,
  count(*) filter (where f.presenca = 'A' and a.status = 'realizada') as abonadas,
  case
    when count(*) filter (where a.status = 'realizada') > 0
    then round(
      100.0 * count(*) filter (where f.presenca in ('P','FJ','A') and a.status = 'realizada')
      / count(*) filter (where a.status = 'realizada'),
      1
    )
    else null
  end as percentual_frequencia
from frequencia f
join aulas a on a.id = f.aula_id
group by f.matricula_id, a.diario_id, a.bimestre;

-- ============================================================
-- View: Frequência global por aluno (todas as matérias)
-- ============================================================

create or replace view vw_frequencia_global as
select
  f.matricula_id,
  a.bimestre,
  count(*) filter (where a.status = 'realizada') as total_aulas,
  count(*) filter (where f.presenca in ('P','FJ','A') and a.status = 'realizada') as presencas_efetivas,
  case
    when count(*) filter (where a.status = 'realizada') > 0
    then round(
      100.0 * count(*) filter (where f.presenca in ('P','FJ','A') and a.status = 'realizada')
      / count(*) filter (where a.status = 'realizada'),
      1
    )
    else null
  end as percentual_frequencia
from frequencia f
join aulas a on a.id = f.aula_id
group by f.matricula_id, a.bimestre;
