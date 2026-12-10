-- 09/12/2026 — Bimestre devido: com algum bimestre abaixo de 50 (depois da recuperação e do conselho do
-- bimestre), o aluno fica REPROVADO na matéria mesmo com média anual de 50 ou mais.
-- O conselho final com nota de 50 ou mais aprova. Bimestre sem nota (aluno que entrou no meio do ano) não conta.

drop function if exists calc_anual(bigint);
create function calc_anual(p_diario_id bigint)
returns table (
  matricula_id bigint, b1 numeric, b2 numeric, b3 numeric, b4 numeric, bimestres int,
  media_anual numeric, rec_final numeric, conselho_final numeric, resultado_final numeric, origem text,
  devidos int, reprovado boolean
)
language sql stable security definer set search_path = public as $$
  with x as (
    select c.matricula_id as mat,
           max(c.media_final) filter (where c.bimestre = 1) as b1,
           max(c.media_final) filter (where c.bimestre = 2) as b2,
           max(c.media_final) filter (where c.bimestre = 3) as b3,
           max(c.media_final) filter (where c.bimestre = 4) as b4,
           count(c.media_final)::int as n,
           count(c.media_final) filter (where c.media_final < 50)::int as nd,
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
  ),
  r as (
    select x.*, ajp.rf, ajp.cf,
           coalesce(ajp.cf, case when ajp.rf is not null and x.ma < 50 then least(50, greatest(x.ma, ajp.rf)) else x.ma end) as res,
           case when ajp.cf is not null then 'conselho'
                when ajp.rf is not null and x.ma < 50 then 'recuperacao'
                when x.ma is not null then 'calculada' end as ori
    from x left join ajp on ajp.mat = x.mat
  )
  select r.mat, r.b1, r.b2, r.b3, r.b4, r.n, r.ma, r.rf, r.cf, r.res, r.ori, r.nd,
         (r.nd > 0 and r.res >= 50 and coalesce(r.cf, 0) < 50)
  from r;
$$;
revoke execute on function calc_anual(bigint) from public, anon, authenticated;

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
               'devidos', x.devidos, 'reprovado', x.reprovado,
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
               'devidos', (select c.devidos from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'reprovado', (select c.reprovado from calc_anual(d.id) c where c.matricula_id = v_m.id),
               'bimestres_com_nota', (select count(c.media_final) from calc_bimestre(d.id, null) c
                                      where c.matricula_id = v_m.id))
             order by ar.ordem, mt.ordem), '[]'::jsonb)
      from diarios d join materias mt on mt.id = d.materia_id join areas ar on ar.id = mt.area_id
      where d.turma_id = v_m.turma_id and d.ano_letivo = v_m.ano_letivo
        and (v_tudo or eh_professor_do(d.id)))
  );
end;
$$;
