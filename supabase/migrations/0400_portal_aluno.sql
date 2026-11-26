-- ============================================================
-- 0400_portal_aluno.sql — Login do Aluno (CPF + Data de Nascimento)
-- Sem troca obrigatória de senha — DOB é a verificação
-- ============================================================

-- ============================================================
-- Sessões de alunos (tokens de acesso)
-- ============================================================

create table sessoes_aluno (
  id            uuid primary key default gen_random_uuid(),
  aluno_id      bigint not null references alunos(id),
  token         text not null unique,
  ip            inet,
  user_agent    text,
  criado_em     timestamptz not null default now(),
  expira_em     timestamptz not null default (now() + interval '30 minutes'),
  ultimo_acesso timestamptz not null default now(),
  ativo         boolean not null default true
);

create index idx_sessoes_aluno_token on sessoes_aluno(token) where ativo = true;
create index idx_sessoes_aluno_id on sessoes_aluno(aluno_id) where ativo = true;

-- ============================================================
-- Função de login do aluno (CPF + data de nascimento)
-- Retorna token de sessão ou erro
-- ============================================================

create or replace function login_aluno(
  p_cpf text,
  p_nascimento date
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_aluno record;
  v_token text;
  v_sessao_id uuid;
begin
  -- Limpar CPF (só dígitos)
  p_cpf := regexp_replace(p_cpf, '[^0-9]', '', 'g');

  -- Buscar aluno com matrícula ativa
  select a.id, a.nome, a.cpf, a.nascimento
  into v_aluno
  from alunos a
  join matriculas m on m.aluno_id = a.id
  where a.cpf = p_cpf
    and a.nascimento = p_nascimento
    and m.situacao = 'ativo'
    and m.ano_letivo = extract(year from current_date)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'CPF ou data de nascimento inválidos');
  end if;

  -- Gerar token seguro
  v_token := encode(gen_random_bytes(32), 'hex');

  -- Desativar sessões anteriores do mesmo aluno
  update sessoes_aluno
  set ativo = false
  where aluno_id = v_aluno.id and ativo = true;

  -- Criar nova sessão (30 min de expiração)
  insert into sessoes_aluno (aluno_id, token, expira_em)
  values (v_aluno.id, v_token, now() + interval '30 minutes')
  returning id into v_sessao_id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'aluno_id', v_aluno.id,
    'nome', v_aluno.nome
  );
end;
$$;

-- ============================================================
-- Função para validar sessão do aluno (chamada a cada request)
-- ============================================================

create or replace function validar_sessao_aluno(p_token text)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_sessao record;
begin
  select s.*, a.nome as aluno_nome
  into v_sessao
  from sessoes_aluno s
  join alunos a on a.id = s.aluno_id
  where s.token = p_token
    and s.ativo = true
    and s.expira_em > now();

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Sessão inválida ou expirada');
  end if;

  -- Renovar sessão (auto-logout 30min de inatividade)
  update sessoes_aluno
  set ultimo_acesso = now(),
      expira_em = now() + interval '30 minutes'
  where id = v_sessao.id;

  return jsonb_build_object(
    'ok', true,
    'aluno_id', v_sessao.aluno_id,
    'nome', v_sessao.aluno_nome
  );
end;
$$;

-- ============================================================
-- Função: boletim do aluno (notas + frequência)
-- ============================================================

create or replace function boletim_aluno(p_aluno_id bigint, p_ano_letivo int default null)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ano int;
  v_resultado jsonb;
begin
  v_ano := coalesce(p_ano_letivo, extract(year from current_date)::int);

  select jsonb_build_object(
    'aluno', (
      select jsonb_build_object('id', a.id, 'nome', a.nome, 'ra', a.ra)
      from alunos a where a.id = p_aluno_id
    ),
    'turma', (
      select jsonb_build_object(
        'id', t.id, 'nome', s.nome || ' ' || t.nome,
        'serie', s.nome, 'segmento', s.segmento
      )
      from matriculas m
      join turmas t on t.id = m.turma_id
      join series s on s.id = t.serie_id
      where m.aluno_id = p_aluno_id
        and m.ano_letivo = v_ano
        and m.situacao = 'ativo'
      limit 1
    ),
    'notas', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'materia', mat.nome,
          'area', ar.nome,
          'diario_id', d.id,
          'medias', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'bimestre', r.bimestre,
                'media_bimestral', r.media_bimestral,
                'media_continuas', r.media_continuas,
                'media_base', r.media_base,
                'recuperacao', r.recuperacao,
                'conselho', r.conselho,
                'acrescimo', r.acrescimo,
                'bonus', r.bonus,
                'resultado', r.resultado
              )
              order by r.bimestre
            ), '[]'::jsonb)
            from calc_medias(d.id) r
            join matriculas m2 on m2.id = r.matricula_id
            where m2.aluno_id = p_aluno_id
          ),
          'media_anual', (
            select r.media_anual
            from calc_medias_anuais(d.id) r
            join matriculas m3 on m3.id = r.matricula_id
            where m3.aluno_id = p_aluno_id
            limit 1
          )
        )
        order by ar.ordem, mat.ordem
      ), '[]'::jsonb)
      from diarios d
      join turmas t on t.id = d.turma_id
      join materias mat on mat.id = d.materia_id
      join areas ar on ar.id = mat.area_id
      join matriculas m on m.turma_id = t.id
        and m.aluno_id = p_aluno_id
        and m.ano_letivo = v_ano
        and m.situacao = 'ativo'
      where d.ano_letivo = v_ano
    ),
    'frequencia', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'bimestre', vf.bimestre,
          'total_aulas', vf.total_aulas,
          'presencas', vf.presencas_efetivas,
          'percentual', vf.percentual_frequencia
        )
        order by vf.bimestre
      ), '[]'::jsonb)
      from vw_frequencia_global vf
      join matriculas m on m.id = vf.matricula_id
      where m.aluno_id = p_aluno_id
        and m.ano_letivo = v_ano
    )
  ) into v_resultado;

  return v_resultado;
end;
$$;
