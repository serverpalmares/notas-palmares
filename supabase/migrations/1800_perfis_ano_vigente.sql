-- ============================================================
-- 1800_perfis_ano_vigente.sql — Lote 1 da revisão de perfis (30/11/2026)
-- ============================================================
-- 1. Ano letivo vigente (definido pelo Administrador; hoje = 2027).
--    Todas as telas abrem nele, em vez do ano do calendário.
-- 2. "Ver como" de verdade: o banco responde como o usuário escolhido
--    (mesmas turmas, permissões e dados), em modo SOMENTE LEITURA
--    (qualquer gravação é bloqueada enquanto o "Ver como" estiver ativo).
-- 3. listar_diarios(ano, escopo): 'meus' = só os diários atribuídos;
--    'todos' = tudo o que o usuário pode ver (coordenação/admin).
-- 4. mapa_turma: exige permissão (coordenação, secretaria, admin),
--    calcula cada matéria uma única vez, aceita bimestre ou anual.
-- 5. acompanhamento(ano, bimestre): substitui o antigo Painel —
--    % de notas lançadas por diário, pacotes, prazo e alertas.
-- Idempotente: pode ser executada mais de uma vez.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Ano letivo vigente
-- ------------------------------------------------------------
create table if not exists configuracao (
  id          boolean primary key default true check (id),
  ano_vigente int not null
);
insert into configuracao (id, ano_vigente) values (true, 2027) on conflict (id) do nothing;

alter table configuracao enable row level security;
drop policy if exists configuracao_ler on configuracao;
create policy configuracao_ler on configuracao for select to authenticated using (true);
grant select on configuracao to authenticated;

drop trigger if exists audit_configuracao on configuracao;
create trigger audit_configuracao after insert or update or delete on configuracao
  for each row execute function fn_auditoria();

create or replace function ano_vigente()
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select c.ano_vigente from configuracao c where c.id),
                  extract(year from current_date)::int);
$$;

create or replace function definir_ano_vigente(p_ano int)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas o Administrador define o ano letivo vigente');
  end if;
  if not exists (select 1 from turmas where ano_letivo = p_ano and ativa) then
    return jsonb_build_object('ok', false, 'erro',
      format('Ainda não há turmas em %s. Prepare o ano letivo antes de torná-lo vigente.', p_ano));
  end if;
  update configuracao set ano_vigente = p_ano where id;
  return jsonb_build_object('ok', true, 'ano_vigente', p_ano);
end;
$$;

-- ------------------------------------------------------------
-- 2. "Ver como" de verdade, somente leitura
-- ------------------------------------------------------------
alter table ver_como add column if not exists usuario_alvo_id uuid references usuarios(id);
create index if not exists idx_ver_como_ativo on ver_como(admin_id) where fim is null;

-- Sessões antigas eram só visuais: encerrar
update ver_como set fim = now() where fim is null and usuario_alvo_id is null;

-- Quem está de fato logado (ignora o "Ver como")
create or replace function usuario_real()
returns uuid language sql stable security definer set search_path = public as $$
  select id from usuarios where email = (auth.jwt() ->> 'email') and ativo = true;
$$;

-- Usuário "efetivo": o alvo do "Ver como" (se o admin real estiver nesse modo) ou o próprio
create or replace function usuario_corrente()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select vc.usuario_alvo_id
       from ver_como vc
       join usuarios adm  on adm.id = vc.admin_id and adm.perfil = 'administrador'
       join usuarios alvo on alvo.id = vc.usuario_alvo_id and alvo.ativo
      where vc.admin_id = r.id and vc.fim is null
      order by vc.inicio desc limit 1),
    r.id)
  from (select usuario_real() as id) r;
$$;

create or replace function em_ver_como()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ver_como vc
                 where vc.admin_id = usuario_real() and vc.fim is null
                   and vc.usuario_alvo_id is not null);
$$;

-- Auditoria registra sempre quem está de fato logado
create or replace function fn_auditoria()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id)
  values (
    TG_TABLE_NAME,
    coalesce(NEW.id, OLD.id)::text,
    TG_OP::operacao_tipo,
    case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) end,
    case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) end,
    usuario_real()
  );
  return coalesce(NEW, OLD);
end;
$$;

-- Bloqueio de gravação durante o "Ver como" (todas as tabelas, exceto ver_como/auditoria)
create or replace function fn_bloqueia_ver_como()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if em_ver_como() then
    raise exception 'Modo "Ver como" é somente leitura. Saia do "Ver como" para fazer alterações.';
  end if;
  return null;
end;
$$;

do $$
declare r record;
begin
  for r in select tablename from pg_tables
           where schemaname = 'public' and tablename not in ('ver_como', 'auditoria')
  loop
    execute format('drop trigger if exists zz_bloqueia_ver_como on public.%I', r.tablename);
    execute format('create trigger zz_bloqueia_ver_como before insert or update or delete on public.%I
                    for each statement execute function fn_bloqueia_ver_como()', r.tablename);
  end loop;
end $$;

-- Permissões de edição: sempre falsas no "Ver como" (a tela mostra tudo como leitura)
create or replace function pode_editar_notas(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_professor_do(p_diario_id) or eh_coord_do(p_diario_id)
              else eh_coord_serie_do(p_diario_id) end;
$$;

create or replace function pode_coordenar(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_coord_do(p_diario_id)
              else eh_coord_serie_do(p_diario_id) end;
$$;

-- Ativar / desativar usam o usuário REAL
drop function if exists ativar_ver_como(perfil_tipo, bigint);

create or replace function ativar_ver_como(p_usuario_alvo_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := usuario_real();
  v_alvo  record;
begin
  if not exists (select 1 from usuarios where id = v_admin and perfil = 'administrador') then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;
  select * into v_alvo from usuarios where id = p_usuario_alvo_id and ativo;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado ou inativo');
  end if;
  if v_alvo.id = v_admin then
    return jsonb_build_object('ok', false, 'erro', 'Não é possível ver como você mesmo');
  end if;

  update ver_como set fim = now() where admin_id = v_admin and fim is null;
  insert into ver_como (admin_id, perfil_alvo, referencia_id, usuario_alvo_id)
  values (v_admin, v_alvo.perfil, null, v_alvo.id);

  return jsonb_build_object('ok', true, 'perfil', v_alvo.perfil, 'nome', v_alvo.nome, 'email', v_alvo.email);
end;
$$;

create or replace function desativar_ver_como()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update ver_como set fim = now() where admin_id = usuario_real() and fim is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- Lista de usuários para o seletor do "Ver como" (só admin real)
create or replace function ver_como_opcoes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from usuarios where id = usuario_real() and perfil = 'administrador') then
    return '[]'::jsonb;
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome, 'email', u.email, 'perfil', u.perfil)
                                    order by u.nome), '[]'::jsonb)
          from usuarios u where u.ativo and u.id <> usuario_real());
end;
$$;

create or replace function meu_perfil()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user record;
  v_vc   record;
begin
  select * into v_user from usuarios where id = usuario_real();
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não cadastrado');
  end if;

  if v_user.perfil = 'administrador' then
    select vc.inicio, u.id, u.nome, u.email, u.perfil into v_vc
    from ver_como vc join usuarios u on u.id = vc.usuario_alvo_id
    where vc.admin_id = v_user.id and vc.fim is null
    order by vc.inicio desc limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_user.id,
    'email', v_user.email,
    'nome', v_user.nome,
    'perfil', v_user.perfil,
    'ano_vigente', ano_vigente(),
    'anos', (select coalesce(jsonb_agg(x.ano order by x.ano desc), '[]'::jsonb)
             from (select distinct ano_letivo as ano from turmas) x),
    'ver_como', case when v_vc.id is not null then jsonb_build_object(
        'usuario_id', v_vc.id, 'nome', v_vc.nome, 'email', v_vc.email,
        'perfil', v_vc.perfil, 'inicio', v_vc.inicio) end
  );
end;
$$;

-- ------------------------------------------------------------
-- 3. listar_diarios(ano, escopo)
-- ------------------------------------------------------------
drop function if exists listar_diarios(int);

create or replace function listar_diarios(p_ano_letivo int default null, p_escopo text default 'meus')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ano int := coalesce(p_ano_letivo, ano_vigente());
  v_eu  uuid := usuario_corrente();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', d.id,
             'turma', t.nome, 'turma_id', t.id,
             'serie', s.nome, 'serie_id', s.id, 'serie_ordem', s.ordem, 'segmento', s.segmento,
             'turmas_na_serie', (select count(*) from turmas t2
                                 where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa),
             'materia', m.nome, 'materia_id', m.id,
             'area', a.nome, 'area_id', a.id,
             'peso_bimestral', d.peso_bimestral, 'peso_continuas', d.peso_continuas,
             'professores', (select coalesce(jsonb_agg(u.nome order by u.nome), '[]'::jsonb)
                             from atribuicoes at join usuarios u on u.id = at.usuario_id
                             where at.diario_id = d.id),
             'meu', exists (select 1 from atribuicoes at where at.diario_id = d.id and at.usuario_id = v_eu))
           order by s.ordem, t.nome, a.ordem, m.ordem), '[]'::jsonb)
    from diarios d
    join turmas t   on t.id = d.turma_id and t.ativa
    join series s   on s.id = t.serie_id
    join materias m on m.id = d.materia_id
    join areas a    on a.id = m.area_id
    where d.ano_letivo = v_ano
      and case when p_escopo = 'todos' then pode_ver(d.id)
               else eh_professor_do(d.id) end
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. Mapa da turma
-- ------------------------------------------------------------
create or replace function pode_ver_turma(p_turma_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select eh_admin() or eh_secretaria()
      or exists (select 1 from coord_series cs join turmas t on t.serie_id = cs.serie_id
                 where t.id = p_turma_id and cs.usuario_id = usuario_corrente())
      or exists (select 1 from coord_areas ca where ca.usuario_id = usuario_corrente());
$$;

drop function if exists mapa_turma(bigint, int);

-- p_bimestre 1–4 = média final do bimestre; null = média anual
create or replace function mapa_turma(p_turma_id bigint, p_bimestre int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver_turma(p_turma_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver o mapa desta turma');
  end if;

  return jsonb_build_object(
    'ok', true,
    'turma', (select jsonb_build_object('id', t.id, 'serie', s.nome, 'nome', t.nome, 'ano', t.ano_letivo,
                                        'turmas_na_serie', (select count(*) from turmas t2
                                          where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa))
              from turmas t join series s on s.id = t.serie_id where t.id = p_turma_id),
    'materias', (select coalesce(jsonb_agg(jsonb_build_object('diario_id', d.id, 'materia', m.nome, 'area', a.nome)
                                           order by a.ordem, m.ordem), '[]'::jsonb)
                 from diarios d join turmas t on t.id = d.turma_id
                 join materias m on m.id = d.materia_id join areas a on a.id = m.area_id
                 where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo),
    'alunos', (select coalesce(jsonb_agg(jsonb_build_object('matricula_id', mt.id, 'numero', mt.numero,
                                                            'nome', al.nome, 'situacao', mt.situacao)
                                         order by mt.numero nulls last, al.nome), '[]'::jsonb)
               from matriculas mt join alunos al on al.id = mt.aluno_id join turmas t on t.id = mt.turma_id
               where mt.turma_id = p_turma_id and mt.ano_letivo = t.ano_letivo),
    'valores', (select coalesce(jsonb_agg(jsonb_build_array(v.diario_id, v.matricula_id, v.valor)), '[]'::jsonb)
                from (select d.id as diario_id, c.matricula_id,
                             case when p_bimestre is null then round(avg(c.media_final), 2)
                                  else max(c.media_final) end as valor
                      from diarios d join turmas t on t.id = d.turma_id
                      cross join lateral calc_bimestre(d.id, p_bimestre) c
                      where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo
                      group by d.id, c.matricula_id) v
                where v.valor is not null)
  );
end;
$$;

-- ------------------------------------------------------------
-- 5. Acompanhamento de lançamento (antigo Painel)
-- ------------------------------------------------------------
create or replace function acompanhamento(p_ano_letivo int default null, p_bimestre int default 1)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ano int := coalesce(p_ano_letivo, ano_vigente());
begin
  if not (eh_admin() or exists (select 1 from coord_series where usuario_id = usuario_corrente())
                     or exists (select 1 from coord_areas  where usuario_id = usuario_corrente())) then
    return jsonb_build_object('ok', false, 'erro', 'Acompanhamento disponível para coordenação e administração');
  end if;

  return jsonb_build_object(
    'ok', true,
    'ano', v_ano,
    'bimestre', p_bimestre,
    'periodo', (select jsonb_build_object('inicio', p.inicio, 'fim', p.fim, 'aberto', p.aberto,
                                          'prazo', p.prazo_lancamento)
                from periodos p where p.ano_letivo = v_ano and p.bimestre = p_bimestre),
    'diarios', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', x.id, 'serie', x.serie, 'serie_id', x.serie_id, 'turma', x.turma,
               'turmas_na_serie', x.turmas_na_serie,
               'materia', x.materia, 'area', x.area, 'area_id', x.area_id,
               'professores', x.professores,
               'alunos', x.alunos, 'avaliacoes', x.avaliacoes,
               'pacotes_ok', x.pacotes_ok,
               'esperadas', x.avaliacoes_br * x.alunos, 'lancadas', x.lancadas,
               'ultima', x.ultima)
             order by x.serie_ordem, x.turma, x.area_ordem, x.materia_ordem), '[]'::jsonb)
      from (
        select d.id, s.nome as serie, s.id as serie_id, s.ordem as serie_ordem, t.nome as turma,
               (select count(*) from turmas t2 where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa) as turmas_na_serie,
               m.nome as materia, m.ordem as materia_ordem, a.nome as area, a.id as area_id, a.ordem as area_ordem,
               (select coalesce(jsonb_agg(u.nome order by u.nome), '[]'::jsonb)
                  from atribuicoes at join usuarios u on u.id = at.usuario_id where at.diario_id = d.id) as professores,
               (select count(*) from matriculas mt where mt.turma_id = t.id and mt.ano_letivo = v_ano
                  and mt.situacao = 'ativo') as alunos,
               (select count(*) from avaliacoes av where av.diario_id = d.id and av.bimestre = p_bimestre) as avaliacoes,
               (select count(*) from avaliacoes av join pacotes pc on pc.id = av.pacote_id
                  where av.diario_id = d.id and av.bimestre = p_bimestre and pc.bloco <> 'recuperacao') as avaliacoes_br,
               (select count(*) from notas n
                  join avaliacoes av on av.id = n.avaliacao_id
                  join pacotes pc on pc.id = av.pacote_id
                  join matriculas mt on mt.id = n.matricula_id and mt.situacao = 'ativo'
                  where av.diario_id = d.id and av.bimestre = p_bimestre and pc.bloco <> 'recuperacao'
                    and (n.valor is not null or n.nao_avaliado)) as lancadas,
               (select max(n.updated_at) from notas n join avaliacoes av on av.id = n.avaliacao_id
                  where av.diario_id = d.id and av.bimestre = p_bimestre) as ultima,
               ((d.peso_bimestral = 0 or abs(coalesce((select sum(pc.percentual) from pacotes pc
                    where pc.diario_id = d.id and pc.bimestre = p_bimestre and pc.bloco = 'bimestral'), 0) - 100) < 0.01)
                and
                (d.peso_continuas = 0 or abs(coalesce((select sum(pc.percentual) from pacotes pc
                    where pc.diario_id = d.id and pc.bimestre = p_bimestre and pc.bloco = 'continuas'), 0) - 100) < 0.01)
               ) as pacotes_ok
        from diarios d
        join turmas t   on t.id = d.turma_id and t.ativa
        join series s   on s.id = t.serie_id
        join materias m on m.id = d.materia_id
        join areas a    on a.id = m.area_id
        where d.ano_letivo = v_ano and (eh_admin() or eh_coord_do(d.id))
      ) x),
    'alertas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', al.id, 'tipo', al.tipo, 'mensagem', al.mensagem,
                                                   'diario_id', al.diario_id, 'lido', al.lido,
                                                   'autor', u.nome, 'quando', al.created_at)
                                order by al.created_at desc), '[]'::jsonb)
      from (select * from alertas_coordenacao ac
            where ac.bimestre = p_bimestre
              and ac.diario_id in (select d.id from diarios d where d.ano_letivo = v_ano)
              and (eh_admin() or eh_coord_do(ac.diario_id))
            order by ac.created_at desc limit 50) al
      left join usuarios u on u.id = al.autor_id)
  );
end;
$$;

-- ------------------------------------------------------------
-- Permissões das funções
-- ------------------------------------------------------------
revoke execute on function definir_ano_vigente(int) from public, anon;
revoke execute on function ativar_ver_como(uuid) from public, anon;
revoke execute on function desativar_ver_como() from public, anon;
revoke execute on function ver_como_opcoes() from public, anon;
revoke execute on function meu_perfil() from public, anon;
revoke execute on function listar_diarios(int, text) from public, anon;
revoke execute on function mapa_turma(bigint, int) from public, anon;
revoke execute on function acompanhamento(int, int) from public, anon;

grant execute on function ano_vigente() to authenticated;
grant execute on function definir_ano_vigente(int) to authenticated;
grant execute on function ativar_ver_como(uuid) to authenticated;
grant execute on function desativar_ver_como() to authenticated;
grant execute on function ver_como_opcoes() to authenticated;
grant execute on function meu_perfil() to authenticated;
grant execute on function listar_diarios(int, text) to authenticated;
grant execute on function mapa_turma(bigint, int) to authenticated;
grant execute on function acompanhamento(int, int) to authenticated;
