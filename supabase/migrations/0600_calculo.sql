-- ============================================================
-- 0600_calculo.sql — Cálculo de médias (server-side only)
-- Regras completas do Colégio Palmares
-- ============================================================

-- ============================================================
-- calc_medias: retorna médias por aluno × bimestre no diário
-- ============================================================

create or replace function calc_medias(p_diario_id bigint)
returns table (
  matricula_id  bigint,
  bimestre      int,
  media_bimestral numeric,
  media_continuas numeric,
  media_base    numeric,
  recuperacao   numeric,
  conselho      numeric,
  acrescimo     numeric,
  bonus         numeric,
  resultado     numeric
)
language plpgsql
stable
security definer
as $$
declare
  v_peso_bim numeric;
  v_peso_cont numeric;
begin
  -- Buscar pesos do diário
  select d.peso_bimestral, d.peso_continuas
  into v_peso_bim, v_peso_cont
  from diarios d where d.id = p_diario_id;

  return query
  with
  -- Notas por pacote (média ponderada das avaliações)
  notas_pacote as (
    select
      n.matricula_id,
      p.bimestre,
      p.bloco,
      p.codigo,
      p.percentual,
      case
        when sum(case when av.peso > 0 and n.valor is not null then av.peso else 0 end) > 0
        then sum(case when av.peso > 0 then n.valor * av.peso else 0 end)
           / sum(case when av.peso > 0 and n.valor is not null then av.peso else 0 end)
        else null
      end as media_pacote
    from pacotes p
    join avaliacoes av on av.pacote_id = p.id and av.diario_id = p.diario_id
    join notas n on n.avaliacao_id = av.id
    where p.diario_id = p_diario_id
    group by n.matricula_id, p.bimestre, p.bloco, p.codigo, p.percentual
  ),

  -- Nota do bloco (soma ponderada dos pacotes com nota, renormalizada)
  notas_bloco as (
    select
      matricula_id,
      bimestre,
      bloco,
      case
        when sum(case when media_pacote is not null then percentual else 0 end) > 0
        then sum(case when media_pacote is not null then media_pacote * percentual else 0 end)
           / sum(case when media_pacote is not null then percentual else 0 end)
        else null
      end as media_bloco
    from notas_pacote
    group by matricula_id, bimestre, bloco
  ),

  -- Médias por bloco pivotadas
  medias_pivot as (
    select
      matricula_id,
      bimestre,
      max(case when bloco = 'bimestral' then media_bloco end) as bim,
      max(case when bloco = 'continuas' then media_bloco end) as cont,
      max(case when bloco = 'recuperacao' then media_bloco end) as rec
    from notas_bloco
    group by matricula_id, bimestre
  ),

  -- Média base (ponderada bim/cont, ou o que tiver)
  media_calc as (
    select
      matricula_id,
      bimestre,
      bim,
      cont,
      rec,
      case
        when bim is not null and cont is not null
          then round(bim * v_peso_bim + cont * v_peso_cont, 1)
        when bim is not null then round(bim, 1)
        when cont is not null then round(cont, 1)
        else null
      end as mb
    from medias_pivot
  ),

  -- Ajustes pivotados
  ajustes_pivot as (
    select
      a.matricula_id,
      a.diario_id,
      a.bimestre,
      max(case when a.tipo = 'recuperacao' then a.valor end) as v_rec,
      max(case when a.tipo = 'conselho' then a.valor end) as v_conselho,
      sum(case when a.tipo = 'acrescimo' then a.valor else 0 end) as v_acrescimo,
      sum(case when a.tipo = 'bonus' then a.valor else 0 end) as v_bonus
    from ajustes a
    where a.diario_id = p_diario_id
    group by a.matricula_id, a.diario_id, a.bimestre
  )

  select
    mc.matricula_id,
    mc.bimestre,
    round(mc.bim, 1) as media_bimestral,
    round(mc.cont, 1) as media_continuas,
    mc.mb as media_base,

    -- Recuperação: só se média < 50; resultado = max(média, rec), limitado a 50
    case
      when mc.mb is not null and mc.mb < 50
        and coalesce(mc.rec, ap.v_rec) is not null
        then least(greatest(mc.mb, coalesce(mc.rec, ap.v_rec)), 50)
      else null
    end as recuperacao,

    -- Conselho: valor substitui tudo
    ap.v_conselho as conselho,

    -- Acréscimo (0.1-0.9, do professor)
    coalesce(ap.v_acrescimo, 0) as acrescimo,

    -- Bônus (até 10, da coordenação)
    coalesce(ap.v_bonus, 0) as bonus,

    -- Resultado final
    least(
      coalesce(
        ap.v_conselho,                    -- conselho sobrepõe tudo
        case
          when mc.mb is not null and mc.mb < 50 and coalesce(mc.rec, ap.v_rec) is not null
            then least(greatest(mc.mb, coalesce(mc.rec, ap.v_rec)), 50)
          else mc.mb
        end
      ) + coalesce(ap.v_acrescimo, 0) + coalesce(ap.v_bonus, 0),
      100  -- limite máximo
    ) as resultado

  from media_calc mc
  left join ajustes_pivot ap
    on ap.matricula_id = mc.matricula_id
    and ap.bimestre = mc.bimestre;
end;
$$;

-- ============================================================
-- calc_medias_anuais: média simples dos 4 bimestres
-- ============================================================

create or replace function calc_medias_anuais(p_diario_id bigint)
returns table (
  matricula_id bigint,
  media_anual  numeric,
  bimestres_com_nota int
)
language plpgsql
stable
security definer
as $$
begin
  return query
  select
    cm.matricula_id,
    round(avg(cm.resultado), 1) as media_anual,
    count(cm.resultado)::int as bimestres_com_nota
  from calc_medias(p_diario_id) cm
  where cm.resultado is not null
  group by cm.matricula_id;
end;
$$;
