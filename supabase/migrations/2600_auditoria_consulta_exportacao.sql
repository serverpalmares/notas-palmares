-- ============================================================
-- 2600_auditoria_consulta_exportacao.sql — Auditoria com filtros e exportação (09/12/2026)
--
-- 1. _auditoria_legivel(ids): versão legível de registros da auditoria
--    (aluno, diário, bimestre e um detalhe: avaliação, pacote, tipo de ajuste,
--    pessoa, aula...). Interna: sem acesso pela API.
-- 2. auditoria_consultar(...): filtros por período, usuário, o que mudou
--    (tabela), operação e palavra-chave; paginação por id. Só Administrador.
--    Usada pela tela (300 linhas) e pela exportação (páginas de até 5.000).
-- 3. registrar_exportacao aceita o tipo 'auditoria' (só Administrador).
-- ============================================================

-- Busca sem diferenciar maiúsculas nem acentos
-- (SQL simples, sem SET, para o Postgres poder embutir na consulta; só usa funções do pg_catalog)
create or replace function _sem_acento(t text)
returns text language sql immutable as $$
  select translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;

-- ------------------------------------------------------------
-- 1. Versão legível
-- ------------------------------------------------------------
create or replace function _auditoria_legivel(p_ids bigint[])
returns table (
  id bigint, quando timestamptz, usuario_id uuid, usuario_nome text, usuario_email text,
  tabela text, operacao text, registro_id text,
  aluno text, diario text, bimestre int, detalhe text,
  antes jsonb, depois jsonb
)
language sql stable security definer set search_path = public as $$
  with base as (
    select a.*, coalesce(a.dados_depois, a.dados_antes) as d
    from auditoria a
    where a.id = any(p_ids)
  ),
  chaves as (
    select b.*,
      case when b.tabela in ('notas', 'ajustes', 'frequencia') then (b.d->>'matricula_id')::bigint
           when b.tabela = 'matriculas' then b.registro_id::bigint end as k_matricula,
      case when b.tabela = 'alunos' then b.registro_id::bigint
           when b.tabela in ('alunos_dados', 'responsaveis', 'matriculas') then (b.d->>'aluno_id')::bigint end as k_aluno,
      case when b.tabela = 'notas' then (b.d->>'avaliacao_id')::bigint
           when b.tabela = 'avaliacoes' then b.registro_id::bigint end as k_avaliacao,
      case when b.tabela in ('frequencia', 'registro_aula') then (b.d->>'aula_id')::bigint end as k_aula,
      case when b.tabela in ('ajustes', 'avaliacoes', 'pacotes', 'atribuicoes', 'quadro_aulas') then (b.d->>'diario_id')::bigint
           when b.tabela = 'diarios' then b.registro_id::bigint end as k_diario,
      case when b.tabela in ('matriculas', 'quadro_aulas') then (b.d->>'turma_id')::bigint end as k_turma,
      case when b.tabela = 'usuarios' then b.registro_id::uuid
           when b.tabela in ('atribuicoes', 'coord_series', 'coord_areas') then (b.d->>'usuario_id')::uuid end as k_pessoa
    from base b
  ),
  res as (
    select c.*,
      av.nome as av_nome,
      coalesce(av.diario_id, (avh.dd->>'diario_id')::bigint) as av_diario,
      coalesce(av.bimestre, (avh.dd->>'bimestre')::int) as av_bimestre,
      coalesce(av.nome, avh.dd->>'nome') as av_nome_final,
      au.diario_id as aula_diario, au.bimestre as aula_bimestre, au.data as aula_data,
      mt.aluno_id as mt_aluno, mt.turma_id as mt_turma
    from chaves c
    left join avaliacoes av on av.id = c.k_avaliacao
    -- avaliação excluída: nome e diário vêm do último registro dela na auditoria
    left join lateral (
      select coalesce(a2.dados_antes, a2.dados_depois) as dd
      from auditoria a2
      where av.id is null and c.k_avaliacao is not null
        and a2.tabela = 'avaliacoes' and a2.registro_id = c.k_avaliacao::text
      order by a2.id desc limit 1
    ) avh on true
    left join aulas au on au.id = c.k_aula
    left join matriculas mt on mt.id = c.k_matricula
  )
  select r.id, r.created_at, r.usuario_id, u.nome, u.email,
    r.tabela, r.operacao::text, r.registro_id,
    al.nome as aluno,
    case when dm.id is not null then concat_ws(' · ', mm.nome, concat_ws(' ', ds.nome, dt.nome), dm.ano_letivo::text)
         when tt.id is not null then concat_ws(' · ', concat_ws(' ', ts.nome, tt.nome), tt.ano_letivo::text) end as diario,
    coalesce(case when r.tabela in ('ajustes', 'avaliacoes', 'pacotes', 'periodos') then (r.d->>'bimestre')::int end,
             r.av_bimestre, r.aula_bimestre) as bimestre,
    case r.tabela
      when 'notas' then r.av_nome_final
      when 'avaliacoes' then r.d->>'nome'
      when 'ajustes' then initcap(r.d->>'tipo')
      when 'pacotes' then concat_ws(' – ', r.d->>'codigo', nullif(r.d->>'descricao', ''))
      when 'frequencia' then 'Aula de ' || to_char(r.aula_data, 'DD/MM/YYYY')
      when 'registro_aula' then 'Aula de ' || to_char(r.aula_data, 'DD/MM/YYYY')
      when 'usuarios' then concat_ws(' – ', coalesce(pe.nome, r.d->>'nome'), coalesce(pe.email, r.d->>'email'))
      when 'atribuicoes' then pe.nome
      when 'coord_series' then concat_ws(' – ', pe.nome, cs.nome)
      when 'coord_areas' then concat_ws(' – ', pe.nome, ca.nome)
      when 'periodos' then concat_ws(' ', r.d->>'ano_letivo', (r.d->>'bimestre') || 'º bimestre')
      when 'responsaveis' then r.d->>'nome'
      when 'calendario_letivo' then concat_ws(' – ', to_char((r.d->>'data')::date, 'DD/MM/YYYY'), r.d->>'descricao')
      when 'ver_como' then r.d->>'perfil_alvo'
    end as detalhe,
    r.dados_antes, r.dados_depois
  from res r
  left join usuarios u on u.id = r.usuario_id
  left join alunos al on al.id = coalesce(r.k_aluno, r.mt_aluno)
  left join diarios dm on dm.id = coalesce(r.k_diario, r.av_diario, r.aula_diario)
  left join materias mm on mm.id = dm.materia_id
  left join turmas dt on dt.id = dm.turma_id
  left join series ds on ds.id = dt.serie_id
  left join turmas tt on dm.id is null and tt.id = coalesce(r.k_turma, r.mt_turma)
  left join series ts on ts.id = tt.serie_id
  left join usuarios pe on pe.id = r.k_pessoa
  left join series cs on r.tabela = 'coord_series' and cs.id = (r.d->>'serie_id')::bigint
  left join areas ca on r.tabela = 'coord_areas' and ca.id = (r.d->>'area_id')::bigint;
$$;

-- ------------------------------------------------------------
-- Palavra-chave: filtra uma lista de ids da auditoria por UMA palavra.
-- Em vez de traduzir cada registro (lento com 100 mil+ linhas), primeiro acha
-- os cadastros cujo nome contém a palavra (alunos, usuários, diários, turmas,
-- avaliações, inclusive excluídas) e depois filtra a auditoria pelas chaves
-- desses cadastros ou pelo texto dos dados antes/depois.
-- ------------------------------------------------------------
create or replace function _auditoria_busca(p_ids bigint[], p_palavra text)
returns bigint[] language plpgsql stable security definer set search_path = public as $$
declare
  v_p     text := _sem_acento(p_palavra);         -- sem acento
  v_bruta text := lower(coalesce(p_palavra, '')); -- como digitado
  v_alunos text[]; v_matriculas text[]; v_usuarios text[]; v_turmas text[];
  v_diarios text[]; v_avaliacoes text[]; v_aulas text[];
begin
  if v_p = '' then return p_ids; end if;

  v_alunos := array(select id::text from alunos where position(v_p in _sem_acento(nome)) > 0
                    or position(v_p in lower(coalesce(ra, ''))) > 0);
  v_matriculas := array(select id::text from matriculas where aluno_id::text = any(v_alunos));
  v_usuarios := array(select id::text from usuarios where position(v_p in _sem_acento(concat_ws(' ', nome, email))) > 0);
  v_turmas := array(select t.id::text from turmas t join series s on s.id = t.serie_id
                    where position(v_p in _sem_acento(concat_ws(' ', s.nome, t.nome, s.nome || ' ' || t.nome))) > 0);
  v_diarios := array(select d.id::text from diarios d
                       join materias m on m.id = d.materia_id
                       join turmas t on t.id = d.turma_id
                       join series s on s.id = t.serie_id
                     where position(v_p in _sem_acento(concat_ws(' ', m.nome, s.nome || ' ' || t.nome))) > 0);
  v_avaliacoes := array(
      select id::text from avaliacoes
      where position(v_p in _sem_acento(nome)) > 0 or diario_id::text = any(v_diarios)
    union
      select a.registro_id from auditoria a      -- avaliações já excluídas
      where a.tabela = 'avaliacoes'
        and (position(v_p in _sem_acento(coalesce(a.dados_antes, a.dados_depois) ->> 'nome')) > 0
             or coalesce(a.dados_antes, a.dados_depois) ->> 'diario_id' = any(v_diarios)));
  v_aulas := array(select id::text from aulas where diario_id::text = any(v_diarios));

  return array(
    select a.id
    from auditoria a
    cross join lateral (select coalesce(a.dados_depois, a.dados_antes) as d,
                               lower(concat_ws(' ', a.dados_antes::text, a.dados_depois::text)) as t) x
    where a.id in (select unnest(p_ids))
      and (   a.usuario_id::text in (select unnest(v_usuarios))
           or x.d ->> 'matricula_id' in (select unnest(v_matriculas))
           or x.d ->> 'avaliacao_id' in (select unnest(v_avaliacoes))
           or x.d ->> 'diario_id'    in (select unnest(v_diarios))
           or x.d ->> 'usuario_id'   in (select unnest(v_usuarios))
           or x.d ->> 'aluno_id'     in (select unnest(v_alunos))
           or x.d ->> 'aula_id'      in (select unnest(v_aulas))
           or x.d ->> 'turma_id'     in (select unnest(v_turmas))
           or (a.tabela = 'alunos'     and a.registro_id in (select unnest(v_alunos)))
           or (a.tabela = 'usuarios'   and a.registro_id in (select unnest(v_usuarios)))
           or (a.tabela = 'matriculas' and a.registro_id in (select unnest(v_matriculas)))
           or (a.tabela = 'avaliacoes' and a.registro_id in (select unnest(v_avaliacoes)))
           or (a.tabela = 'diarios'    and a.registro_id in (select unnest(v_diarios)))
           or position(v_bruta in x.t) > 0
           or (v_p <> v_bruta and position(v_p in x.t) > 0))
    order by a.id desc);
end;
$$;

-- ------------------------------------------------------------
-- 2. Consulta com filtros (tela e exportação)
-- ------------------------------------------------------------
-- p_usuario: null/'' = todos · 'sistema' = sem usuário (importações, rotinas) · uuid
-- p_tabelas: null = todas · p_operacoes: null = todas (INSERT, UPDATE, DELETE)
-- p_busca: palavra-chave (sem acento, sem diferenciar maiúsculas)
-- p_antes_id: paginação (próxima página = ids menores que o último recebido)
-- Retorna { ok, total, linhas: [...] }; total só na primeira página.
-- p_so_ids = true (exportação): { ok, total, ids: [...] } com até 100.000 ids, do mais
-- recente ao mais antigo; as linhas vêm depois, em lotes, por auditoria_linhas(ids).
-- Assim a palavra-chave é procurada uma vez só, e não a cada página.
create or replace function auditoria_consultar(
  p_inicio date,
  p_fim date,
  p_usuario text default null,
  p_tabelas text[] default null,
  p_operacoes text[] default null,
  p_busca text default null,
  p_limite int default 300,
  p_antes_id bigint default null,
  p_so_ids boolean default false
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_lim     int := case when p_so_ids then 100000
                        else least(greatest(coalesce(p_limite, 300), 1), 5000) end;
  v_ini     timestamptz;
  v_fim     timestamptz;
  v_usuario uuid;
  v_sistema boolean := false;
  v_busca   text := nullif(btrim(p_busca), '');
  v_palavra text;
  v_ids     bigint[];
  v_pagina  bigint[];
  v_total   bigint;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Somente o Administrador consulta a auditoria');
  end if;
  if p_inicio is null or p_fim is null or p_fim < p_inicio then
    return jsonb_build_object('ok', false, 'erro', 'Período inválido');
  end if;
  if p_operacoes is not null and not (p_operacoes <@ array['INSERT', 'UPDATE', 'DELETE']) then
    return jsonb_build_object('ok', false, 'erro', 'Operação inválida');
  end if;

  -- datas no horário de Brasília, fim inclusivo
  v_ini := p_inicio::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';

  if nullif(p_usuario, '') = 'sistema' then
    v_sistema := true;
  elsif nullif(p_usuario, '') is not null then
    begin
      v_usuario := p_usuario::uuid;
    exception when others then
      return jsonb_build_object('ok', false, 'erro', 'Usuário inválido');
    end;
  end if;

  if v_busca is null then
    -- sem palavra-chave: filtra pelo índice e só traduz a página
    if p_antes_id is null then
      select count(*) into v_total from auditoria a
      where a.created_at >= v_ini and a.created_at < v_fim
        and (v_usuario is null or a.usuario_id = v_usuario)
        and (not v_sistema or a.usuario_id is null)
        and (p_tabelas is null or a.tabela = any(p_tabelas))
        and (p_operacoes is null or a.operacao::text = any(p_operacoes));
    end if;
    v_pagina := array(
      select a.id from auditoria a
      where a.created_at >= v_ini and a.created_at < v_fim
        and (v_usuario is null or a.usuario_id = v_usuario)
        and (not v_sistema or a.usuario_id is null)
        and (p_tabelas is null or a.tabela = any(p_tabelas))
        and (p_operacoes is null or a.operacao::text = any(p_operacoes))
        and (p_antes_id is null or a.id < p_antes_id)
      order by a.id desc limit v_lim);
  else
    -- com palavra-chave: todas as palavras precisam aparecer (em qualquer campo)
    v_ids := array(
      select a.id from auditoria a
      where a.created_at >= v_ini and a.created_at < v_fim
        and (v_usuario is null or a.usuario_id = v_usuario)
        and (not v_sistema or a.usuario_id is null)
        and (p_tabelas is null or a.tabela = any(p_tabelas))
        and (p_operacoes is null or a.operacao::text = any(p_operacoes))
        and (p_antes_id is null or a.id < p_antes_id)
      order by a.id desc);
    foreach v_palavra in array regexp_split_to_array(btrim(p_busca), '\s+') loop
      exit when cardinality(v_ids) = 0;
      v_ids := _auditoria_busca(v_ids, v_palavra);
    end loop;
    if p_antes_id is null then v_total := cardinality(v_ids); end if;
    v_pagina := v_ids[1:v_lim];
  end if;

  if p_so_ids then
    return jsonb_build_object('ok', true, 'total', v_total, 'ids', to_jsonb(v_pagina));
  end if;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'linhas', _auditoria_json(v_pagina));
end;
$$;

-- Linhas legíveis de ids já filtrados (exportação em lotes de até 5.000)
create or replace function auditoria_linhas(p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Somente o Administrador consulta a auditoria');
  end if;
  if cardinality(p_ids) > 5000 then
    return jsonb_build_object('ok', false, 'erro', 'No máximo 5.000 registros por vez');
  end if;
  return jsonb_build_object('ok', true, 'linhas', _auditoria_json(p_ids));
end;
$$;

-- JSON das linhas legíveis (interna)
create or replace function _auditoria_json(p_ids bigint[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'quando', l.quando, 'usuario_nome', l.usuario_nome, 'usuario_email', l.usuario_email,
        'tabela', l.tabela, 'operacao', l.operacao, 'registro_id', l.registro_id,
        'aluno', l.aluno, 'diario', l.diario, 'bimestre', l.bimestre, 'detalhe', l.detalhe,
        'antes', l.antes, 'depois', l.depois) order by l.id desc)
      from _auditoria_legivel(p_ids) l), '[]'::jsonb);
$$;

-- ------------------------------------------------------------
-- 3. Registro de exportação: tipo 'auditoria' (só Administrador)
-- ------------------------------------------------------------
create or replace function registrar_exportacao(p_tipo text, p_formato text, p_detalhe jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
begin
  if usuario_real() is null then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não identificado');
  end if;
  v_ok := case
    when p_tipo in ('alunos', 'ficha', 'responsaveis', 'notas', 'carometro') then pode_exportar_relatorios()
    when p_tipo in ('boletim_aluno', 'boletim_turma') then pode_exportar_relatorios() or eh_coordenacao()
    when p_tipo = 'auditoria' then eh_admin()
    else false end;
  if not v_ok then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para exportar este relatório');
  end if;
  if p_formato not in ('pdf', 'xlsx') then
    return jsonb_build_object('ok', false, 'erro', 'Formato inválido');
  end if;
  insert into exportacoes (usuario_id, como_id, tipo, formato, detalhe)
  values (usuario_real(), usuario_corrente(), p_tipo, p_formato, p_detalhe);
  return jsonb_build_object('ok', true);
end;
$$;

-- ------------------------------------------------------------
-- Permissões (funções novas nascem com EXECUTE para authenticated pelos
-- default privileges da 2401; as internas ficam só para service_role)
-- ------------------------------------------------------------
revoke execute on function _sem_acento(text) from public, anon, authenticated;
revoke execute on function _auditoria_legivel(bigint[]) from public, anon, authenticated;
revoke execute on function _auditoria_busca(bigint[], text) from public, anon, authenticated;
grant execute on function _auditoria_busca(bigint[], text) to service_role;
grant execute on function _sem_acento(text) to service_role;
grant execute on function _auditoria_legivel(bigint[]) to service_role;

revoke execute on function _auditoria_json(bigint[]) from public, anon, authenticated;
grant execute on function _auditoria_json(bigint[]) to service_role;

revoke execute on function auditoria_consultar(date, date, text, text[], text[], text, int, bigint, boolean) from public, anon;
grant execute on function auditoria_consultar(date, date, text, text[], text[], text, int, bigint, boolean) to authenticated, service_role;
revoke execute on function auditoria_linhas(bigint[]) from public, anon;
grant execute on function auditoria_linhas(bigint[]) to authenticated, service_role;

revoke execute on function registrar_exportacao(text, text, jsonb) from public, anon;
grant execute on function registrar_exportacao(text, text, jsonb) to authenticated, service_role;
