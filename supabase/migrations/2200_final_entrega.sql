-- ============================================================
-- 2200_final_entrega.sql (04/12/2026)
-- 1. Recuperação: aluno com média + arredondamento + bônus >= 50 não está em recuperação
-- 2. Recuperação final e Conselho final (sobre a média anual)
-- 3. Digitação: abrir/fechar para todos e por professor (só Administrador)
-- 4. Entrega do bimestre pelo professor; devolução pela coordenação/admin
-- 5. Professor lança o conselho do bimestre e o final
-- Idempotente.
-- ============================================================

-- ---------- tabelas ----------
alter table configuracao add column if not exists digitacao_aberta boolean not null default true;

create table if not exists digitacao_professor (
  usuario_id   uuid primary key references usuarios(id) on delete cascade,
  aberta       boolean not null,
  definido_por uuid references usuarios(id),
  created_at   timestamptz not null default now()
);

-- sem linha = aberto
create table if not exists periodo_final (
  ano_letivo int primary key,
  aberto     boolean not null default true
);

create table if not exists ajustes_anuais (
  id            bigint generated always as identity primary key,
  matricula_id  bigint not null references matriculas(id),
  diario_id     bigint not null references diarios(id),
  tipo          text not null check (tipo in ('recuperacao_final', 'conselho_final')),
  valor         numeric(5,2) check (valor between 0 and 100),   -- nulo = removido
  justificativa text,
  autor_id      uuid not null references usuarios(id),
  created_at    timestamptz not null default now()
);
create index if not exists idx_ajustes_anuais on ajustes_anuais(diario_id, matricula_id);

create table if not exists entregas (
  id         bigint generated always as identity primary key,
  diario_id  bigint not null references diarios(id) on delete cascade,
  bimestre   int not null check (bimestre between 1 and 4),
  acao       text not null check (acao in ('entregue', 'devolvida')),
  pendencias int not null default 0,
  motivo     text,
  autor_id   uuid not null references usuarios(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_entregas on entregas(diario_id, bimestre);

do $$
declare t text;
begin
  foreach t in array array['digitacao_professor', 'periodo_final', 'ajustes_anuais', 'entregas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);   -- acesso só pelas funções
    execute format('drop trigger if exists zz_bloqueia_ver_como on %I', t);
    execute format('create trigger zz_bloqueia_ver_como before insert or update or delete on %I
                    for each statement execute function fn_bloqueia_ver_como()', t);
  end loop;
end $$;

-- ---------- permissões ----------
create or replace function digitacao_liberada()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select dp.aberta from digitacao_professor dp where dp.usuario_id = usuario_corrente()),
                  (select c.digitacao_aberta from configuracao c where c.id), true);
$$;

create or replace function bimestre_entregue(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select e.acao = 'entregue' from entregas e
                   where e.diario_id = p_diario_id and e.bimestre = p_bimestre
                   order by e.id desc limit 1), false);
$$;

-- Chamada e plano de aula NÃO são afetados por entrega nem pelo fechamento da digitação
create or replace function pode_editar_aulas(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_professor_do(p_diario_id) or eh_coord_do(p_diario_id)
              else eh_coord_serie_do(p_diario_id) end;
$$;

do $$
declare r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('diario_aulas', 'aula_carregar', 'aula_salvar')
             and p.prosrc like '%pode_editar_notas(%'
  loop
    execute replace(pg_get_functiondef(r.oid), 'pode_editar_notas(', 'pode_editar_aulas(');
  end loop;
end $$;

-- Notas, avaliações, pacotes e arredondamento
create or replace function pode_editar_notas(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_coord_do(p_diario_id)
                   or (eh_professor_do(p_diario_id) and digitacao_liberada()
                       and not bimestre_entregue(p_diario_id, p_bimestre))
              else eh_coord_serie_do(p_diario_id) end;
$$;

-- Conselho do bimestre: continua liberado ao professor depois da entrega
create or replace function pode_conselho(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_coord_do(p_diario_id)
                   or (eh_professor_do(p_diario_id) and digitacao_liberada())
              else eh_coord_serie_do(p_diario_id) end;
$$;

create or replace function final_aberto(p_diario_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select f.aberto from periodo_final f join diarios d on d.ano_letivo = f.ano_letivo
                   where d.id = p_diario_id), true);
$$;

create or replace function pode_lancar_final(p_diario_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select not em_ver_como() and
         case when final_aberto(p_diario_id)
              then eh_admin() or eh_coord_do(p_diario_id)
                   or (eh_professor_do(p_diario_id) and digitacao_liberada())
              else eh_coord_serie_do(p_diario_id) end;
$$;

-- ---------- cálculo do bimestre ----------
create or replace function calc_bimestre(p_diario_id bigint, p_bimestre int default null)
returns table (
  matricula_id     bigint,
  bimestre         int,
  nota_bimestral   numeric,
  nota_continuas   numeric,
  nota_recuperacao numeric,
  media_calculada  numeric,
  apos_recuperacao numeric,
  conselho         numeric,
  acrescimo        numeric,
  bonus            numeric,
  media_final      numeric,
  origem           text
)
language sql stable security definer set search_path = public as $$
  with d as (
    select id, turma_id, ano_letivo, peso_bimestral as pb, peso_continuas as pc
    from diarios where id = p_diario_id
  ),
  pac as (
    select n.matricula_id as mat, av.bimestre as bim, p.bloco, p.codigo, p.percentual,
           sum(av.peso * n.valor) / sum(av.peso) as nota
    from avaliacoes av
    join pacotes p on p.id = av.pacote_id
    join notas n on n.avaliacao_id = av.id and n.valor is not null
    where av.diario_id = p_diario_id and av.peso > 0
      and (p_bimestre is null or av.bimestre = p_bimestre)
    group by 1, 2, 3, 4, 5
  ),
  blocos as (
    select mat, bim, bloco, sum(nota * percentual) / sum(percentual) as nota
    from pac where percentual > 0
    group by 1, 2, 3
  ),
  piv as (
    select mat, bim,
           max(nota) filter (where bloco = 'bimestral')   as nb,
           max(nota) filter (where bloco = 'continuas')   as nc,
           max(nota) filter (where bloco = 'recuperacao') as nr
    from blocos group by 1, 2
  ),
  aj as (
    select distinct on (a.matricula_id, a.bimestre, a.tipo)
           a.matricula_id as mat, a.bimestre as bim, a.tipo, a.valor
    from ajustes a
    where a.diario_id = p_diario_id and (p_bimestre is null or a.bimestre = p_bimestre)
      and a.tipo in ('conselho', 'acrescimo', 'bonus')
    order by a.matricula_id, a.bimestre, a.tipo, a.created_at desc, a.id desc
  ),
  ajp as (
    select mat, bim,
           max(valor) filter (where tipo = 'conselho')  as cons,
           max(valor) filter (where tipo = 'acrescimo') as acr,
           max(valor) filter (where tipo = 'bonus')     as bon
    from aj group by 1, 2
  )
  select m.id, b.b,
         round(p.nb, 2), round(p.nc, 2), round(p.nr, 2),
         round(x1.mc, 2), round(x2.ar, 2),
         ajp.cons, ajp.acr, ajp.bon,
         round(x4.fin, 2),
         case when ajp.cons is not null then 'conselho'
              when x2.ar is distinct from x1.mc then 'recuperacao'
              when x1.mc is not null then 'calculada' end
  from d
  join matriculas m on m.turma_id = d.turma_id and m.ano_letivo = d.ano_letivo
  cross join generate_series(1, 4) b(b)
  left join piv p on p.mat = m.id and p.bim = b.b
  left join ajp on ajp.mat = m.id and ajp.bim = b.b
  cross join lateral (select case when d.pb = 0 then p.nc
                                  when d.pc = 0 then p.nb
                                  when p.nb is not null and p.nc is not null then p.nb * d.pb + p.nc * d.pc
                                  else coalesce(p.nb, p.nc) end as mc) x1
  -- 04/12/2026: arredondamento e bônus contam para o aluno não entrar em recuperação
  cross join lateral (select case when p.nr is not null
                                   and round(x1.mc + coalesce(ajp.acr, 0) + coalesce(ajp.bon, 0), 2) < 50
                                  then least(50, greatest(x1.mc, p.nr))
                                  else x1.mc end as ar) x2
  cross join lateral (select coalesce(ajp.cons, x2.ar) as res) x3
  -- 30/11/2026: com conselho, a nota do conselho é a média final (acréscimo e bônus não somam,
  -- mas continuam registrados e aparecem para a coordenação na análise)
  cross join lateral (select case when ajp.cons is not null then least(100, ajp.cons)
                                  when x3.res is null then null
                                  else least(100, x3.res + coalesce(ajp.acr, 0) + coalesce(ajp.bon, 0)) end as fin) x4
  where p_bimestre is null or b.b = p_bimestre;
$$;

-- ---------- cálculo anual ----------
create or replace function calc_anual(p_diario_id bigint)
returns table (
  matricula_id bigint, b1 numeric, b2 numeric, b3 numeric, b4 numeric, bimestres int,
  media_anual numeric, rec_final numeric, conselho_final numeric, resultado_final numeric, origem text
)
language sql stable security definer set search_path = public as $$
  with x as (
    select c.matricula_id as mat,
           max(c.media_final) filter (where c.bimestre = 1) as b1,
           max(c.media_final) filter (where c.bimestre = 2) as b2,
           max(c.media_final) filter (where c.bimestre = 3) as b3,
           max(c.media_final) filter (where c.bimestre = 4) as b4,
           count(c.media_final)::int as n,
           round(avg(c.media_final), 2) as ma
    from calc_bimestre(p_diario_id, null) c group by c.matricula_id
  ),
  aj as (
    select distinct on (a.matricula_id, a.tipo) a.matricula_id as mat, a.tipo, a.valor
    from ajustes_anuais a where a.diario_id = p_diario_id
    order by a.matricula_id, a.tipo, a.id desc
  ),
  ajp as (
    select mat, max(valor) filter (where tipo = 'recuperacao_final') as rf,
                max(valor) filter (where tipo = 'conselho_final')    as cf
    from aj group by mat
  )
  select x.mat, x.b1, x.b2, x.b3, x.b4, x.n, x.ma, ajp.rf, ajp.cf,
         coalesce(ajp.cf, case when ajp.rf is not null and x.ma < 50 then least(50, greatest(x.ma, ajp.rf)) else x.ma end),
         case when ajp.cf is not null then 'conselho'
              when ajp.rf is not null and x.ma < 50 then 'recuperacao'
              when x.ma is not null then 'calculada' end
  from x left join ajp on ajp.mat = x.mat;
$$;

create or replace function diario_anual(p_diario_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  return jsonb_build_object('ok', true,
    'permissoes', jsonb_build_object('lancar', pode_lancar_final(p_diario_id)),
    'aberto', final_aberto(p_diario_id),
    'linhas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'matricula_id', m.id, 'numero', m.numero, 'nome', al.nome, 'situacao', m.situacao,
               'b1', x.b1, 'b2', x.b2, 'b3', x.b3, 'b4', x.b4, 'bimestres', x.bimestres,
               'media_anual', x.media_anual, 'rec_final', x.rec_final, 'conselho_final', x.conselho_final,
               'resultado_final', x.resultado_final, 'origem', x.origem,
               'historico', (select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'valor', a.valor,
                                'justificativa', a.justificativa, 'por', u.nome, 'em', a.created_at) order by a.id desc), '[]'::jsonb)
                             from ajustes_anuais a left join usuarios u on u.id = a.autor_id
                             where a.diario_id = p_diario_id and a.matricula_id = m.id))
             order by m.numero nulls last, al.nome), '[]'::jsonb)
      from calc_anual(p_diario_id) x
      join matriculas m on m.id = x.matricula_id
      join alunos al on al.id = m.aluno_id));
end;
$$;

create or replace function diario_salvar_final(p_diario_id bigint, p_matricula_id bigint, p_tipo text,
                                               p_valor numeric, p_justificativa text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_mat record; v_atual numeric; v_media numeric; v_just text := nullif(trim(coalesce(p_justificativa, '')), '');
begin
  if p_tipo not in ('recuperacao_final', 'conselho_final') then
    return jsonb_build_object('ok', false, 'erro', 'Tipo inválido');
  end if;
  if not pode_lancar_final(p_diario_id) then
    return jsonb_build_object('ok', false, 'erro',
      case when final_aberto(p_diario_id) then 'Sem permissão ou digitação fechada'
           else 'Notas finais fechadas: apenas a coordenação de série pode corrigir' end);
  end if;
  select m.id, m.situacao into v_mat
  from matriculas m join diarios d on d.turma_id = m.turma_id and d.ano_letivo = m.ano_letivo
  where m.id = p_matricula_id and d.id = p_diario_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Aluno não pertence a esta turma'); end if;
  if v_mat.situacao <> 'ativo' then return jsonb_build_object('ok', false, 'erro', 'Aluno não está ativo nesta turma'); end if;

  if p_valor is not null then
    if p_valor < 0 or p_valor > 100 then return jsonb_build_object('ok', false, 'erro', 'A nota deve ficar entre 0 e 100'); end if;
    if p_tipo = 'conselho_final' and v_just is null then
      return jsonb_build_object('ok', false, 'erro', 'A justificativa é obrigatória');
    end if;
    if p_tipo = 'recuperacao_final' then
      select media_anual into v_media from calc_anual(p_diario_id) c where c.matricula_id = p_matricula_id;
      if v_media is null or v_media >= 50 then
        return jsonb_build_object('ok', false, 'erro', 'Recuperação final é só para média anual abaixo de 50');
      end if;
    end if;
  end if;

  select valor into v_atual from ajustes_anuais
  where diario_id = p_diario_id and matricula_id = p_matricula_id and tipo = p_tipo order by id desc limit 1;
  if round(p_valor, 2) is not distinct from v_atual and p_tipo = 'recuperacao_final' then
    return jsonb_build_object('ok', true);
  end if;
  if p_valor is null and v_atual is null then return jsonb_build_object('ok', true); end if;

  insert into ajustes_anuais (matricula_id, diario_id, tipo, valor, justificativa, autor_id)
  values (p_matricula_id, p_diario_id, p_tipo, round(p_valor, 2), v_just, usuario_corrente());
  if not final_aberto(p_diario_id) then
    perform gerar_alerta('alteracao_pos_fechamento', 'Nota final corrigida com o período final fechado', p_diario_id, 4, null);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- ajustes do bimestre ----------
create or replace function diario_salvar_ajuste(p_diario_id bigint, p_bimestre int, p_matricula_id bigint,
                                                p_tipo text, p_valor numeric, p_justificativa text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_aberto boolean := periodo_aberto(p_diario_id, p_bimestre);
  v_tipo ajuste_tipo; v_mat record; v_atual numeric; v_just text := nullif(trim(coalesce(p_justificativa, '')), '');
begin
  if p_tipo not in ('acrescimo', 'conselho', 'bonus') then
    return jsonb_build_object('ok', false, 'erro', 'Tipo de ajuste inválido');
  end if;
  v_tipo := p_tipo::ajuste_tipo;

  if v_tipo = 'acrescimo' and not pode_editar_notas(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para lançar (bimestre fechado, entregue ou digitação fechada)');
  elsif v_tipo = 'conselho' and not pode_conselho(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para lançar o conselho (bimestre ou digitação fechados)');
  elsif v_tipo = 'bonus' and not pode_coordenar(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'O bônus é lançado pela coordenação');
  end if;

  select m.id, m.situacao into v_mat
  from matriculas m join diarios d on d.turma_id = m.turma_id and d.ano_letivo = m.ano_letivo
  where m.id = p_matricula_id and d.id = p_diario_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Aluno não pertence a esta turma'); end if;
  if v_mat.situacao <> 'ativo' then return jsonb_build_object('ok', false, 'erro', 'Aluno não está ativo nesta turma'); end if;

  if p_valor is not null then
    if v_tipo = 'acrescimo' and (p_valor not between 0.1 and 0.9 or p_valor * 10 <> round(p_valor * 10)) then
      return jsonb_build_object('ok', false, 'erro', 'Acréscimo deve ser de 0,1 a 0,9');
    elsif v_tipo = 'bonus' and (p_valor <= 0 or p_valor > 10) then
      return jsonb_build_object('ok', false, 'erro', 'Bônus deve ser maior que 0 e no máximo 10 pontos');
    elsif v_tipo = 'conselho' and (p_valor < 0 or p_valor > 100) then
      return jsonb_build_object('ok', false, 'erro', 'Nota do conselho deve ficar entre 0 e 100');
    end if;
    if v_tipo in ('conselho', 'bonus') and v_just is null then
      return jsonb_build_object('ok', false, 'erro', 'A justificativa é obrigatória');
    end if;
  end if;

  select valor into v_atual from ajustes
  where diario_id = p_diario_id and bimestre = p_bimestre and matricula_id = p_matricula_id and tipo = v_tipo
  order by created_at desc, id desc limit 1;
  if p_valor is null and v_atual is null then return jsonb_build_object('ok', true); end if;

  insert into ajustes (matricula_id, diario_id, bimestre, tipo, valor, justificativa, autor_id)
  values (p_matricula_id, p_diario_id, p_bimestre, v_tipo, round(p_valor, 2), v_just, usuario_corrente());
  if not v_aberto then
    perform gerar_alerta('alteracao_pos_fechamento', 'Ajuste de ' || p_tipo || ' com o ' || p_bimestre || 'º bimestre fechado', p_diario_id, p_bimestre, null);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- entrega ----------
-- O que falta no bimestre (avisa, não bloqueia)
create or replace function _pendencias_entrega(p_diario_id bigint, p_bimestre int)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select * from diarios where id = p_diario_id),
  al as (
    select m.id, m.numero, a.nome from d
    join matriculas m on m.turma_id = d.turma_id and m.ano_letivo = d.ano_letivo and m.situacao = 'ativo'
    join alunos a on a.id = m.aluno_id
  ),
  av as (
    select v.id, v.nome, p.bloco from avaliacoes v join pacotes p on p.id = v.pacote_id
    where v.diario_id = p_diario_id and v.bimestre = p_bimestre and p.bloco <> 'recuperacao'
  ),
  falta as (
    select al.numero, al.nome as aluno, string_agg(av.nome, ', ' order by av.id) as oque
    from al cross join av
    left join notas n on n.avaliacao_id = av.id and n.matricula_id = al.id
    where n.id is null or (n.valor is null and not n.nao_avaliado)
    group by al.id, al.numero, al.nome
  ),
  rec as (
    select al.numero, al.nome as aluno, 'abaixo de 50 sem nota de recuperação' as oque
    from calc_bimestre(p_diario_id, p_bimestre) c join al on al.id = c.matricula_id
    where c.nota_recuperacao is null and c.conselho is null and c.media_final < 50
  ),
  geral as (
    select 'Nenhuma avaliação lançada neste bimestre' as texto where not exists (select 1 from av)
    union all
    select 'Pacotes da ' || b.nome || ' não somam 100%'
    from d cross join lateral (values ('bimestral', 'Prova Bimestral', d.peso_bimestral), ('continuas', 'Contínuas', d.peso_continuas)) b(bloco, nome, peso)
    where b.peso > 0 and abs(coalesce((select sum(p.percentual) from pacotes p
            where p.diario_id = p_diario_id and p.bimestre = p_bimestre and p.bloco::text = b.bloco), 0) - 100) >= 0.01
  )
  select jsonb_build_object(
    'geral', (select coalesce(jsonb_agg(texto), '[]'::jsonb) from geral),
    'alunos', (select coalesce(jsonb_agg(jsonb_build_object('numero', numero, 'aluno', aluno, 'oque', oque)
                               order by numero nulls last, aluno), '[]'::jsonb)
               from (select * from falta union all select * from rec) t));
$$;

create or replace function diario_situacao(p_diario_id bigint, p_bimestre int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_e record; v_entregue boolean; v_prof boolean;
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  select e.*, u.nome as por into v_e from entregas e left join usuarios u on u.id = e.autor_id
  where e.diario_id = p_diario_id and e.bimestre = p_bimestre order by e.id desc limit 1;
  v_entregue := coalesce(v_e.acao = 'entregue', false);
  v_prof := eh_professor_do(p_diario_id);
  return jsonb_build_object(
    'ok', true,
    'entregue', v_entregue,
    'ultima', case when v_e.id is not null then jsonb_build_object('acao', v_e.acao, 'por', v_e.por,
                 'em', v_e.created_at, 'motivo', v_e.motivo, 'pendencias', v_e.pendencias) end,
    'professor', v_prof,
    'digitacao_fechada', v_prof and not digitacao_liberada(),
    'pode_conselho', pode_conselho(p_diario_id, p_bimestre),
    'pode_entregar', v_prof and not v_entregue and not em_ver_como(),
    'pode_devolver', v_entregue and (eh_admin() or eh_coord_do(p_diario_id)) and not em_ver_como());
end;
$$;

create or replace function diario_pendencias(p_diario_id bigint, p_bimestre int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  return jsonb_build_object('ok', true) || _pendencias_entrega(p_diario_id, p_bimestre);
end;
$$;

create or replace function diario_entregar(p_diario_id bigint, p_bimestre int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_p jsonb;
begin
  if em_ver_como() or not eh_professor_do(p_diario_id) then
    return jsonb_build_object('ok', false, 'erro', 'Só o professor deste diário pode entregar');
  end if;
  if bimestre_entregue(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'Este bimestre já foi entregue');
  end if;
  v_p := _pendencias_entrega(p_diario_id, p_bimestre);
  insert into entregas (diario_id, bimestre, acao, pendencias, autor_id)
  values (p_diario_id, p_bimestre, 'entregue',
          jsonb_array_length(v_p->'alunos') + jsonb_array_length(v_p->'geral'), usuario_corrente());
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function diario_devolver(p_diario_id bigint, p_bimestre int, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if em_ver_como() or not (eh_admin() or eh_coord_do(p_diario_id)) then
    return jsonb_build_object('ok', false, 'erro', 'Só a coordenação ou o Administrador devolvem o diário');
  end if;
  if not bimestre_entregue(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'Este bimestre não está entregue');
  end if;
  insert into entregas (diario_id, bimestre, acao, motivo, autor_id)
  values (p_diario_id, p_bimestre, 'devolvida', nullif(trim(coalesce(p_motivo, '')), ''), usuario_corrente());
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function entregas_bimestre(p_ano_letivo int, p_bimestre int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('diario_id', x.diario_id, 'acao', x.acao, 'em', x.created_at,
                                               'por', u.nome, 'pendencias', x.pendencias)), '[]'::jsonb)
  from (select distinct on (e.diario_id) e.* from entregas e join diarios d on d.id = e.diario_id
        where d.ano_letivo = p_ano_letivo and e.bimestre = p_bimestre
          and (eh_admin() or eh_coord_do(e.diario_id))
        order by e.diario_id, e.id desc) x
  left join usuarios u on u.id = x.autor_id;
$$;

-- ---------- digitação (Administrador) ----------
create or replace function digitacao_painel(p_ano_letivo int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ano int := coalesce(p_ano_letivo, ano_vigente());
begin
  if not eh_admin() then return jsonb_build_object('ok', false, 'erro', 'Apenas o Administrador'); end if;
  return jsonb_build_object('ok', true, 'ano', v_ano,
    'geral', (select digitacao_aberta from configuracao where id),
    'final_aberto', coalesce((select aberto from periodo_final where ano_letivo = v_ano), true),
    'professores', (
      select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome, 'email', u.email, 'aberta', dp.aberta,
                                                   'diarios', q.n) order by u.nome), '[]'::jsonb)
      from usuarios u
      join (select at.usuario_id, count(*) as n from atribuicoes at join diarios d on d.id = at.diario_id
            where d.ano_letivo = v_ano group by at.usuario_id) q on q.usuario_id = u.id
      left join digitacao_professor dp on dp.usuario_id = u.id
      where u.ativo));
end;
$$;

-- Abrir/fechar para todos também limpa as exceções por professor
create or replace function digitacao_geral(p_aberta boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() or em_ver_como() then return jsonb_build_object('ok', false, 'erro', 'Apenas o Administrador'); end if;
  update configuracao set digitacao_aberta = p_aberta where id;
  delete from digitacao_professor where usuario_id is not null;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function digitacao_de(p_usuario_id uuid, p_aberta boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() or em_ver_como() then return jsonb_build_object('ok', false, 'erro', 'Apenas o Administrador'); end if;
  if p_aberta is null then
    delete from digitacao_professor where usuario_id = p_usuario_id;
  else
    insert into digitacao_professor (usuario_id, aberta, definido_por) values (p_usuario_id, p_aberta, usuario_corrente())
    on conflict (usuario_id) do update set aberta = excluded.aberta, definido_por = excluded.definido_por, created_at = now();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function periodo_final_definir(p_ano_letivo int, p_aberto boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() or em_ver_como() then return jsonb_build_object('ok', false, 'erro', 'Apenas o Administrador'); end if;
  insert into periodo_final (ano_letivo, aberto) values (p_ano_letivo, p_aberto)
  on conflict (ano_letivo) do update set aberto = excluded.aberto;
  return jsonb_build_object('ok', true);
end;
$$;


-- ---------- mapas e boletim: o "anual" passa a ser o resultado final ----------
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
                from (select d.id as diario_id, c.matricula_id, c.valor
                      from diarios d join turmas t on t.id = d.turma_id
                      cross join lateral (
                        select x.matricula_id, x.resultado_final as valor from calc_anual(d.id) x where p_bimestre is null
                        union all
                        select y.matricula_id, y.media_final from calc_bimestre(d.id, p_bimestre) y where p_bimestre is not null
                      ) c
                      where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo) v
                where v.valor is not null)
  );
end;
$$;

create or replace function mapa_turma_todos(p_turma_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver_turma(p_turma_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver o mapa desta turma');
  end if;
  return (select mapa_turma(p_turma_id, 1) - 'valores') || jsonb_build_object(
    'valores', (select coalesce(jsonb_agg(jsonb_build_array(v.diario_id, v.matricula_id, v.b1, v.b2, v.b3, v.b4, v.anual)), '[]'::jsonb)
                from (select d.id as diario_id, c.matricula_id, c.b1, c.b2, c.b3, c.b4, c.resultado_final as anual
                      from diarios d join turmas t on t.id = d.turma_id
                      cross join lateral calc_anual(d.id) c
                      where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo) v
                where coalesce(v.b1, v.b2, v.b3, v.b4, v.anual) is not null));
end;
$$;

create or replace function boletim_matricula(p_matricula_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_m      record;
  v_tudo   boolean := eh_admin() or eh_secretaria() or eh_coordenacao();
begin
  select m.id, m.aluno_id, m.turma_id, m.ano_letivo, m.numero, m.situacao, a.nome, a.foto_path,
         s.nome as serie, t.nome as turma,
         (select count(*) from turmas t2 where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa) as qtd
    into v_m
  from matriculas m join alunos a on a.id = m.aluno_id
  join turmas t on t.id = m.turma_id join series s on s.id = t.serie_id
  where m.id = p_matricula_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Matrícula não encontrada'); end if;

  if not v_tudo and not exists (select 1 from diarios d where d.turma_id = v_m.turma_id
                                and d.ano_letivo = v_m.ano_letivo and eh_professor_do(d.id)) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver o boletim deste aluno');
  end if;

  return jsonb_build_object(
    'ok', true,
    'analise', v_tudo,
    'aluno', jsonb_build_object('aluno_id', v_m.aluno_id, 'matricula_id', v_m.id, 'nome', v_m.nome,
                                'numero', v_m.numero, 'situacao', v_m.situacao, 'foto_path', v_m.foto_path,
                                'serie', v_m.serie, 'turma', v_m.turma, 'turmas_na_serie', v_m.qtd, 'ano', v_m.ano_letivo),
    'materias', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'diario_id', d.id, 'materia', mt.nome, 'area', ar.nome,
               'peso_bimestral', d.peso_bimestral, 'peso_continuas', d.peso_continuas,
               'bimestres', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'bimestre', c.bimestre, 'prova', c.nota_bimestral, 'continuas', c.nota_continuas,
                                 'recuperacao', c.nota_recuperacao, 'calculada', c.media_calculada,
                                 'apos_recuperacao', c.apos_recuperacao, 'conselho', c.conselho,
                                 'acrescimo', c.acrescimo, 'bonus', c.bonus, 'final', c.media_final, 'origem', c.origem,
                                 'faltas', (select count(*) from frequencia f join aulas au on au.id = f.aula_id
                                            where au.diario_id = d.id and au.bimestre = c.bimestre
                                              and f.matricula_id = v_m.id and f.presenca = 'F'),
                                 'aulas', (select count(*) from frequencia f join aulas au on au.id = f.aula_id
                                           where au.diario_id = d.id and au.bimestre = c.bimestre and f.matricula_id = v_m.id))
                               order by c.bimestre), '[]'::jsonb)
                             from calc_bimestre(d.id, null) c where c.matricula_id = v_m.id),
               'anual', (select round(avg(c.media_final), 2) from calc_bimestre(d.id, null) c
                         where c.matricula_id = v_m.id),
               'rec_final', (select c.rec_final from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'conselho_final', (select c.conselho_final from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'resultado_final', (select c.resultado_final from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'origem_final', (select c.origem from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'bimestres_com_nota', (select count(c.media_final) from calc_bimestre(d.id, null) c
                                      where c.matricula_id = v_m.id))
             order by ar.ordem, mt.ordem), '[]'::jsonb)
      from diarios d join materias mt on mt.id = d.materia_id join areas ar on ar.id = mt.area_id
      where d.turma_id = v_m.turma_id and d.ano_letivo = v_m.ano_letivo
        and (v_tudo or eh_professor_do(d.id)))
  );
end;
$$;

-- ---------- permissões das funções ----------
revoke execute on function calc_bimestre(bigint, int) from public, anon, authenticated;
revoke execute on function calc_anual(bigint) from public, anon, authenticated;
revoke execute on function _pendencias_entrega(bigint, int) from public, anon, authenticated;

do $do$
declare f text;
begin
  foreach f in array array[
    'diario_anual(bigint)', 'diario_salvar_final(bigint, bigint, text, numeric, text)',
    'diario_salvar_ajuste(bigint, int, bigint, text, numeric, text)',
    'diario_situacao(bigint, int)', 'diario_pendencias(bigint, int)', 'diario_entregar(bigint, int)',
    'diario_devolver(bigint, int, text)', 'entregas_bimestre(int, int)', 'digitacao_painel(int)',
    'digitacao_geral(boolean)', 'digitacao_de(uuid, boolean)', 'periodo_final_definir(int, boolean)',
    'mapa_turma(bigint, int)', 'mapa_turma_todos(bigint)', 'boletim_matricula(bigint)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $do$;
