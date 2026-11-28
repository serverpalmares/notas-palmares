-- ============================================================
-- 1700_diario_pacotes.sql — Diário (lançamento de notas) no padrão da v0.1
-- ============================================================
-- 1. Notas: "-" (não avaliado) separado de vazio e de zero; 2 casas decimais
-- 2. Pacotes B1–B4 / C1–C6 / R1–R4 por diário e bimestre (descrição + %),
--    soma de 100% por bloco libera o lançamento daquele bloco
-- 3. Ajustes (acréscimo, conselho, bônus) como histórico: o valor vigente é o
--    último registro; remover = registro com valor nulo. Nada se perde.
-- 4. Cálculo igual à v0.1/planilhas 2026:
--    pacote = média ponderada (peso 1–9; peso 0 registra sem contar)
--    bloco  = Σ(pacote × %) / Σ(% dos pacotes com nota)
--    média  = Bimestral × peso + Contínuas × peso (só um bloco → vale ele)
--    recuperação: só se média < 50 → máx(média, rec), limite 50
--    conselho substitui o resultado; + acréscimo + bônus; limite 100
-- 5. Regra do bimestre fechado: só a coordenação de série corrige
-- 6. Escrita em notas/pacotes/avaliações/ajustes só pelas funções
--    (antes qualquer usuário logado conseguia gravar notas direto na tabela)
-- ============================================================

-- ---------- 1. Notas ----------
alter table notas alter column valor type numeric(5,2);
alter table notas add column if not exists nao_avaliado boolean not null default false;
alter table notas add column if not exists atualizado_por uuid references usuarios(id);
alter table notas drop constraint if exists notas_valor_ou_traco;
alter table notas add constraint notas_valor_ou_traco check (not (valor is not null and nao_avaliado));

-- ---------- 2. Pacotes ----------
alter table pacotes drop constraint if exists pacotes_codigo_ok;
alter table pacotes add constraint pacotes_codigo_ok check (codigo ~ '^(B[1-4]|C[1-6]|R[1-4])$');
alter table pacotes drop constraint if exists pacotes_bloco_ok;
alter table pacotes add constraint pacotes_bloco_ok check (
  left(codigo, 1) = case bloco when 'bimestral' then 'B' when 'continuas' then 'C' else 'R' end);
alter table pacotes drop constraint if exists pacotes_unico;
alter table pacotes add constraint pacotes_unico unique (diario_id, bimestre, codigo);

-- ---------- 3. Ajustes como histórico ----------
alter table ajustes alter column valor drop not null;
alter table ajustes alter column valor type numeric(5,2);
create index if not exists idx_ajustes_vigente on ajustes (diario_id, bimestre, matricula_id, tipo, created_at desc, id desc);

create index if not exists idx_auditoria_notas_matricula on auditoria ((coalesce(dados_depois, dados_antes) ->> 'matricula_id'))
  where tabela = 'notas';

create or replace function fn_alerta_bonus()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.tipo = 'bonus' and NEW.valor is not null then
    perform gerar_alerta('bonus_registrado', 'Bônus de ' || NEW.valor || ' pontos registrado',
      NEW.diario_id, NEW.bimestre,
      jsonb_build_object('matricula_id', NEW.matricula_id, 'valor', NEW.valor, 'justificativa', NEW.justificativa));
  end if;
  return NEW;
end;
$$;

-- ---------- Auxiliares ----------
create or replace function _bloco_do_codigo(p_codigo text)
returns bloco_tipo language sql immutable as $$
  select (case left(p_codigo, 1) when 'B' then 'bimestral' when 'C' then 'continuas' else 'recuperacao' end)::bloco_tipo;
$$;

-- Conselho e bônus: coordenação (série ou área) e admin; bimestre fechado → só coordenação de série
create or replace function pode_coordenar(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer set search_path = public as $$
  select case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_coord_do(p_diario_id)
              else eh_coord_serie_do(p_diario_id) end;
$$;

-- Bloco liberado: pacotes somam 100% e o bloco tem peso no diário (recuperação não tem peso)
create or replace function bloco_liberado(p_diario_id bigint, p_bimestre int, p_bloco bloco_tipo)
returns boolean language sql stable security definer set search_path = public as $$
  select abs(coalesce((select sum(percentual) from pacotes
                       where diario_id = p_diario_id and bimestre = p_bimestre and bloco = p_bloco), 0) - 100) < 0.01
     and (p_bloco = 'recuperacao'
          or (select case p_bloco when 'bimestral' then peso_bimestral else peso_continuas end
              from diarios where id = p_diario_id) > 0);
$$;

-- ---------- 4. Cálculo ----------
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
  cross join lateral (select case when p.nr is not null and x1.mc < 50
                                  then least(50, greatest(x1.mc, p.nr))
                                  else x1.mc end as ar) x2
  cross join lateral (select coalesce(ajp.cons, x2.ar) as res) x3
  cross join lateral (select case when x3.res is null then null
                                  else least(100, x3.res + coalesce(ajp.acr, 0) + coalesce(ajp.bon, 0)) end as fin) x4
  where p_bimestre is null or b.b = p_bimestre;
$$;

-- calc_medias (usado por painel, mapa da turma e boletim) passa a usar o mesmo cálculo
create or replace function calc_medias(p_diario_id bigint)
returns table (
  matricula_id bigint, bimestre int, media_bimestral numeric, media_continuas numeric,
  media_base numeric, recuperacao numeric, conselho numeric, acrescimo numeric,
  bonus numeric, resultado numeric
)
language sql stable security definer set search_path = public as $$
  select c.matricula_id, c.bimestre, c.nota_bimestral, c.nota_continuas, c.media_calculada,
         case when c.apos_recuperacao is distinct from c.media_calculada then c.apos_recuperacao end,
         c.conselho, coalesce(c.acrescimo, 0), coalesce(c.bonus, 0), c.media_final
  from calc_bimestre(p_diario_id, null) c
  where c.media_final is not null or c.media_calculada is not null
     or c.conselho is not null or c.bonus is not null or c.acrescimo is not null;
$$;

-- Cálculos só por dentro das funções com checagem de permissão
revoke execute on function calc_bimestre(bigint, int) from public, anon, authenticated;
revoke execute on function calc_medias(bigint) from public, anon, authenticated;
revoke execute on function calc_medias_anuais(bigint) from public, anon, authenticated;

-- ---------- API do Diário ----------
create or replace function diario_carregar(p_diario_id bigint, p_bimestre int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_serie bigint; v_materia bigint; v_ano int;
begin
  if not pode_ver(p_diario_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver este diário');
  end if;
  select t.serie_id, d.materia_id, d.ano_letivo into v_serie, v_materia, v_ano
  from diarios d join turmas t on t.id = d.turma_id where d.id = p_diario_id;

  return jsonb_build_object(
    'ok', true,
    'diario', (
      select jsonb_build_object(
        'id', d.id, 'materia', m.nome, 'area', a.nome, 'serie', s.nome, 'turma', t.nome,
        'ano', d.ano_letivo, 'peso_bimestral', d.peso_bimestral, 'peso_continuas', d.peso_continuas,
        'turmas_na_serie', (select count(*) from turmas t2 where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa),
        'professores', (select coalesce(jsonb_agg(u.nome order by u.nome), '[]'::jsonb)
                        from atribuicoes at join usuarios u on u.id = at.usuario_id where at.diario_id = d.id))
      from diarios d
      join turmas t on t.id = d.turma_id
      join series s on s.id = t.serie_id
      join materias m on m.id = d.materia_id
      join areas a on a.id = m.area_id
      where d.id = p_diario_id),
    'periodo', (
      select jsonb_build_object('bimestre', p_bimestre, 'aberto', periodo_aberto(p_diario_id, p_bimestre),
                                'inicio', p.inicio, 'fim', p.fim, 'prazo', p.prazo_lancamento)
      from (select 1) x left join periodos p on p.ano_letivo = v_ano and p.bimestre = p_bimestre),
    'permissoes', jsonb_build_object(
      'editar', pode_editar_notas(p_diario_id, p_bimestre),
      'coordenar', pode_coordenar(p_diario_id, p_bimestre)),
    'pacotes', (
      select jsonb_agg(jsonb_build_object('codigo', c.cod, 'bloco', left(c.cod, 1),
                                          'descricao', p.descricao, 'percentual', coalesce(p.percentual, 0))
                       order by c.ord)
      from unnest(array['B1','B2','B3','B4','C1','C2','C3','C4','C5','C6','R1','R2','R3','R4']) with ordinality c(cod, ord)
      left join pacotes p on p.diario_id = p_diario_id and p.bimestre = p_bimestre and p.codigo = c.cod),
    'avaliacoes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', av.id, 'pacote', p.codigo, 'bloco', left(p.codigo, 1),
                                                   'nome', av.nome, 'data', av.data, 'peso', av.peso, 'ordem', av.ordem)
                                order by av.ordem, av.id), '[]'::jsonb)
      from avaliacoes av join pacotes p on p.id = av.pacote_id
      where av.diario_id = p_diario_id and av.bimestre = p_bimestre),
    'notas', (
      select coalesce(jsonb_agg(jsonb_build_array(n.avaliacao_id, n.matricula_id, n.valor, n.nao_avaliado)), '[]'::jsonb)
      from notas n join avaliacoes av on av.id = n.avaliacao_id
      where av.diario_id = p_diario_id and av.bimestre = p_bimestre),
    'alunos', (
      select coalesce(jsonb_agg(jsonb_build_object('matricula_id', m.id, 'numero', m.numero, 'nome', al.nome,
                                                   'ra', al.ra, 'situacao', m.situacao)
                                order by m.numero nulls last, al.nome), '[]'::jsonb)
      from matriculas m
      join alunos al on al.id = m.aluno_id
      join diarios d on d.turma_id = m.turma_id and d.ano_letivo = m.ano_letivo
      where d.id = p_diario_id),
    'medias', (
      select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from calc_bimestre(p_diario_id, p_bimestre) c),
    'ajustes', (
      select coalesce(jsonb_agg(jsonb_build_object('matricula_id', x.matricula_id, 'tipo', x.tipo, 'valor', x.valor,
                                                   'justificativa', x.justificativa, 'por', u.nome, 'em', x.created_at)), '[]'::jsonb)
      from (select distinct on (a.matricula_id, a.tipo) a.*
            from ajustes a where a.diario_id = p_diario_id and a.bimestre = p_bimestre
            order by a.matricula_id, a.tipo, a.created_at desc, a.id desc) x
      left join usuarios u on u.id = x.autor_id
      where x.valor is not null),
    -- outras turmas da mesma matéria/série em que o usuário também pode lançar (copiar pacotes)
    'irmaos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', d2.id, 'turma', t2.nome) order by t2.nome), '[]'::jsonb)
      from diarios d2 join turmas t2 on t2.id = d2.turma_id
      where d2.materia_id = v_materia and t2.serie_id = v_serie and d2.ano_letivo = v_ano
        and d2.id <> p_diario_id and pode_editar_notas(d2.id, p_bimestre))
  );
end;
$$;

create or replace function diario_salvar_pacotes(p_diario_id bigint, p_bimestre int, p_pacotes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; v_cod text; v_pct numeric; v_desc text; v_s record;
begin
  if not pode_editar_notas(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro',
      case when periodo_aberto(p_diario_id, p_bimestre) then 'Sem permissão para alterar os pacotes deste diário'
           else 'Bimestre fechado: apenas a coordenação de série pode alterar' end);
  end if;
  for it in select * from jsonb_array_elements(p_pacotes) loop
    v_cod := upper(trim(it->>'codigo'));
    if v_cod !~ '^(B[1-4]|C[1-6]|R[1-4])$' then
      return jsonb_build_object('ok', false, 'erro', 'Código de pacote inválido: ' || coalesce(v_cod, '?'));
    end if;
    v_pct := coalesce(nullif(replace(trim(coalesce(it->>'percentual', '')), ',', '.'), '')::numeric, 0);
    if v_pct < 0 or v_pct > 100 then
      return jsonb_build_object('ok', false, 'erro', v_cod || ': percentual deve ficar entre 0 e 100');
    end if;
    v_desc := nullif(trim(coalesce(it->>'descricao', '')), '');
    insert into pacotes (diario_id, bimestre, bloco, codigo, descricao, percentual)
    values (p_diario_id, p_bimestre, _bloco_do_codigo(v_cod), v_cod, v_desc, round(v_pct, 2))
    on conflict (diario_id, bimestre, codigo) do update
      set descricao = excluded.descricao, percentual = excluded.percentual
      where (pacotes.descricao, pacotes.percentual) is distinct from (excluded.descricao, excluded.percentual);
  end loop;
  for v_s in select bloco, sum(percentual) as s from pacotes
             where diario_id = p_diario_id and bimestre = p_bimestre group by bloco loop
    if v_s.s > 100.001 then
      raise exception '%', format('Os pacotes de %s somam %s%% — o máximo é 100%%',
        case v_s.bloco when 'bimestral' then 'Prova Bimestral' when 'continuas' then 'Contínuas' else 'Recuperação' end,
        replace(trim_scale(v_s.s)::text, '.', ','));
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function diario_salvar_avaliacao(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id bigint := nullif(p->>'id', '')::bigint;
  v_diario bigint; v_bim int; v_pac bigint; v_ordem int;
  v_cod text := upper(trim(coalesce(p->>'pacote', '')));
  v_peso int := coalesce(nullif(p->>'peso', '')::int, 1);
  v_nome text := trim(coalesce(p->>'nome', ''));
begin
  if v_id is not null then
    select diario_id, bimestre into v_diario, v_bim from avaliacoes where id = v_id;
  else
    v_diario := (p->>'diario_id')::bigint; v_bim := (p->>'bimestre')::int;
  end if;
  if v_diario is null then return jsonb_build_object('ok', false, 'erro', 'Avaliação não encontrada'); end if;
  if not pode_editar_notas(v_diario, v_bim) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão (ou bimestre fechado)');
  end if;
  if v_nome = '' then return jsonb_build_object('ok', false, 'erro', 'Informe o nome da avaliação'); end if;
  if v_cod !~ '^(B[1-4]|C[1-6]|R[1-4])$' then return jsonb_build_object('ok', false, 'erro', 'Escolha o pacote'); end if;
  if v_peso not between 0 and 9 then return jsonb_build_object('ok', false, 'erro', 'Peso deve ser de 0 a 9'); end if;

  insert into pacotes (diario_id, bimestre, bloco, codigo, percentual)
  values (v_diario, v_bim, _bloco_do_codigo(v_cod), v_cod, 0)
  on conflict (diario_id, bimestre, codigo) do nothing;
  select id into v_pac from pacotes where diario_id = v_diario and bimestre = v_bim and codigo = v_cod;

  if v_id is null then
    select coalesce(max(ordem), 0) + 1 into v_ordem from avaliacoes where diario_id = v_diario and bimestre = v_bim;
    insert into avaliacoes (diario_id, bimestre, pacote_id, nome, data, peso, ordem)
    values (v_diario, v_bim, v_pac, v_nome, nullif(p->>'data', '')::date, v_peso, v_ordem)
    returning id into v_id;
  else
    update avaliacoes set nome = v_nome, data = nullif(p->>'data', '')::date, peso = v_peso, pacote_id = v_pac
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function diario_excluir_avaliacao(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_av record; v_qtd int;
begin
  select * into v_av from avaliacoes where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Avaliação não encontrada'); end if;
  if not pode_editar_notas(v_av.diario_id, v_av.bimestre) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão (ou bimestre fechado)');
  end if;
  delete from notas where avaliacao_id = p_id;
  get diagnostics v_qtd = row_count;
  delete from avaliacoes where id = p_id;
  return jsonb_build_object('ok', true, 'notas_excluidas', v_qtd);
end;
$$;

create or replace function diario_salvar_notas(p_diario_id bigint, p_bimestre int, p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  it jsonb; v_av record; v_mat record; v_n record;
  v_val numeric; v_na boolean; v_ant_val numeric; v_ant_na boolean;
  v_eu uuid := usuario_corrente();
  v_salvos int := 0; v_conf jsonb := '[]'::jsonb; v_erros jsonb := '[]'::jsonb;
  v_aberto boolean := periodo_aberto(p_diario_id, p_bimestre);
begin
  if not pode_editar_notas(p_diario_id, p_bimestre) then
    return jsonb_build_object('ok', false, 'erro',
      case when v_aberto then 'Sem permissão para lançar notas neste diário'
           else 'Bimestre fechado: apenas a coordenação de série pode corrigir notas' end);
  end if;

  for it in select * from jsonb_array_elements(p_itens) loop
    select av.id, p.bloco into v_av
    from avaliacoes av join pacotes p on p.id = av.pacote_id
    where av.id = (it->>'avaliacao_id')::bigint and av.diario_id = p_diario_id and av.bimestre = p_bimestre;
    if not found then
      v_erros := v_erros || jsonb_build_object('item', it, 'erro', 'Avaliação não encontrada'); continue;
    end if;
    if not bloco_liberado(p_diario_id, p_bimestre, v_av.bloco) then
      v_erros := v_erros || jsonb_build_object('item', it, 'erro', 'Os pacotes do bloco precisam somar 100% antes do lançamento'); continue;
    end if;
    select m.id, m.situacao into v_mat
    from matriculas m join diarios d on d.turma_id = m.turma_id and d.ano_letivo = m.ano_letivo
    where m.id = (it->>'matricula_id')::bigint and d.id = p_diario_id;
    if not found then
      v_erros := v_erros || jsonb_build_object('item', it, 'erro', 'Aluno não pertence a esta turma'); continue;
    end if;
    if v_mat.situacao <> 'ativo' then
      v_erros := v_erros || jsonb_build_object('item', it, 'erro', 'Aluno não está ativo nesta turma'); continue;
    end if;

    v_na := coalesce((it->>'nao_avaliado')::boolean, false);
    v_val := case when v_na then null else round(nullif(it->>'valor', '')::numeric, 2) end;
    if v_val is not null and (v_val < 0 or v_val > 100) then
      v_erros := v_erros || jsonb_build_object('item', it, 'erro', 'Nota fora da escala 0 a 100'); continue;
    end if;
    v_ant_val := nullif(it->>'anterior_valor', '')::numeric;
    v_ant_na := coalesce((it->>'anterior_nao_avaliado')::boolean, false);

    select * into v_n from notas where avaliacao_id = v_av.id and matricula_id = v_mat.id for update;
    if found then
      -- alguém mudou enquanto o usuário editava (e para um valor diferente do que ele quer gravar)
      if (v_n.valor is distinct from v_ant_val or v_n.nao_avaliado <> v_ant_na)
         and (v_n.valor is distinct from v_val or v_n.nao_avaliado <> v_na) then
        v_conf := v_conf || jsonb_build_object('avaliacao_id', v_av.id, 'matricula_id', v_mat.id,
          'valor_atual', v_n.valor, 'nao_avaliado_atual', v_n.nao_avaliado,
          'por', (select nome from usuarios where id = v_n.atualizado_por), 'em', v_n.updated_at);
        continue;
      end if;
      if v_val is null and not v_na then
        delete from notas where id = v_n.id;
      elsif v_n.valor is distinct from v_val or v_n.nao_avaliado <> v_na then
        update notas set valor = v_val, nao_avaliado = v_na, atualizado_por = v_eu, updated_at = now() where id = v_n.id;
      end if;
    elsif v_val is not null or v_na then
      insert into notas (avaliacao_id, matricula_id, valor, nao_avaliado, atualizado_por, updated_at)
      values (v_av.id, v_mat.id, v_val, v_na, v_eu, now());
    end if;
    v_salvos := v_salvos + 1;
  end loop;

  if not v_aberto and v_salvos > 0 then
    perform gerar_alerta('alteracao_pos_fechamento',
      v_salvos || ' nota(s) corrigida(s) com o ' || p_bimestre || 'º bimestre fechado',
      p_diario_id, p_bimestre, jsonb_build_object('quantidade', v_salvos));
  end if;
  return jsonb_build_object('ok', true, 'salvos', v_salvos, 'conflitos', v_conf, 'erros', v_erros);
end;
$$;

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

  if not v_aberto then
    if not eh_coord_serie_do(p_diario_id) then
      return jsonb_build_object('ok', false, 'erro', 'Bimestre fechado: apenas a coordenação de série pode corrigir');
    end if;
  elsif v_tipo = 'acrescimo' then
    if not pode_editar_notas(p_diario_id, p_bimestre) then
      return jsonb_build_object('ok', false, 'erro', 'Sem permissão para lançar neste diário');
    end if;
  elsif not (eh_admin() or eh_coord_do(p_diario_id)) then
    return jsonb_build_object('ok', false, 'erro', 'Conselho e bônus são lançados pela coordenação');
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
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function diario_historico(p_diario_id bigint, p_bimestre int, p_matricula_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver(p_diario_id) then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(h order by h.em desc), '[]'::jsonb) from (
      -- notas (inclui avaliações que já foram excluídas)
      select au.created_at as em, u.nome as usuario,
             coalesce(av.nome, (select a2.dados_antes->>'nome' from auditoria a2
                                where a2.tabela = 'avaliacoes' and a2.registro_id = coalesce(au.dados_depois, au.dados_antes)->>'avaliacao_id'
                                order by a2.id desc limit 1), 'avaliação excluída') as oque,
             case when au.dados_antes is null then '' when (au.dados_antes->>'nao_avaliado')::boolean then '-'
                  else coalesce(au.dados_antes->>'valor', '') end as antes,
             case when au.dados_depois is null then '' when (au.dados_depois->>'nao_avaliado')::boolean then '-'
                  else coalesce(au.dados_depois->>'valor', '') end as depois,
             null::text as obs
      from auditoria au
      left join usuarios u on u.id = au.usuario_id
      left join avaliacoes av on av.id = (coalesce(au.dados_depois, au.dados_antes)->>'avaliacao_id')::bigint
      where au.tabela = 'notas'
        and coalesce(au.dados_depois, au.dados_antes)->>'matricula_id' = p_matricula_id::text
        and coalesce(au.dados_depois, au.dados_antes)->>'avaliacao_id' in (
              select id::text from avaliacoes where diario_id = p_diario_id and bimestre = p_bimestre
              union
              select a3.registro_id from auditoria a3
              where a3.tabela = 'avaliacoes' and a3.operacao = 'DELETE'
                and a3.dados_antes->>'diario_id' = p_diario_id::text
                and a3.dados_antes->>'bimestre' = p_bimestre::text)
      union all
      -- acréscimo, conselho e bônus (cada registro é uma alteração)
      select a.created_at, u.nome,
             case a.tipo when 'acrescimo' then 'Acréscimo' when 'conselho' then 'Conselho' when 'bonus' then 'Bônus' else a.tipo::text end,
             coalesce((lag(a.valor) over (partition by a.tipo order by a.created_at, a.id))::text, ''),
             coalesce(a.valor::text, 'removido'),
             a.justificativa
      from ajustes a left join usuarios u on u.id = a.autor_id
      where a.diario_id = p_diario_id and a.bimestre = p_bimestre and a.matricula_id = p_matricula_id
    ) h
  );
end;
$$;

create or replace function diario_anual(p_diario_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  return jsonb_build_object('ok', true, 'linhas', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'matricula_id', m.id, 'numero', m.numero, 'nome', al.nome, 'situacao', m.situacao,
             'b1', x.b1, 'b2', x.b2, 'b3', x.b3, 'b4', x.b4, 'bimestres', x.n, 'media_anual', x.media)
           order by m.numero nulls last, al.nome), '[]'::jsonb)
    from (select c.matricula_id,
                 max(c.media_final) filter (where c.bimestre = 1) as b1,
                 max(c.media_final) filter (where c.bimestre = 2) as b2,
                 max(c.media_final) filter (where c.bimestre = 3) as b3,
                 max(c.media_final) filter (where c.bimestre = 4) as b4,
                 count(c.media_final)::int as n,
                 round(avg(c.media_final), 2) as media
          from calc_bimestre(p_diario_id, null) c group by c.matricula_id) x
    join matriculas m on m.id = x.matricula_id
    join alunos al on al.id = m.aluno_id));
end;
$$;

-- ---------- 6. Escrita só pelas funções ----------
drop policy if exists notas_manage on notas;
drop policy if exists pacotes_manage on pacotes;
drop policy if exists avaliacoes_manage on avaliacoes;
drop policy if exists ajustes_manage on ajustes;
drop policy if exists notas_select on notas;
create policy notas_select on notas for select to authenticated
  using (exists (select 1 from avaliacoes av where av.id = notas.avaliacao_id and pode_ver(av.diario_id)));
revoke insert, update, delete on notas, ajustes, avaliacoes, pacotes from anon, authenticated;
drop policy if exists auditoria_insert on auditoria;
revoke insert, update, delete on auditoria from anon, authenticated;

-- funções antigas de gravação (substituídas pelas diario_*)
drop function if exists salvar_notas(bigint, int, jsonb);
drop function if exists salvar_notas(jsonb);
drop function if exists salvar_avaliacao(jsonb);
drop function if exists salvar_pacotes(jsonb);
drop function if exists salvar_ajuste(jsonb);

do $do$
declare f text;
begin
  foreach f in array array[
    'diario_carregar(bigint, int)', 'diario_salvar_pacotes(bigint, int, jsonb)',
    'diario_salvar_avaliacao(jsonb)', 'diario_excluir_avaliacao(bigint)',
    'diario_salvar_notas(bigint, int, jsonb)', 'diario_salvar_ajuste(bigint, int, bigint, text, numeric, text)',
    'diario_historico(bigint, int, bigint)', 'diario_anual(bigint)',
    'pode_coordenar(bigint, int)', 'bloco_liberado(bigint, int, bloco_tipo)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $do$;
