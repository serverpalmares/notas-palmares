-- ============================================================
-- 2500_otimiza_telas.sql — telas de coordenação/administração mais rápidas
-- Mesma regra de visibilidade de antes (pode_ver / eh_admin / eh_coord_do), mas a identidade
-- do usuário é resolvida UMA vez por chamada e os diários visíveis são filtrados em bloco,
-- em vez de refazer ~6 consultas de permissão para cada diário.
-- Aplicada em produção em 08/12/2026 (equivalência conferida contra a regra antiga).
-- ============================================================

-- diários que o usuário (ou o "ver como" ativo) coordena: série OU área  (= eh_coord_do em bloco)
create or replace function _diarios_coordenados()
returns setof bigint
language sql stable security definer set search_path = public, extensions as $$
  select d.id from diarios d join turmas t on t.id = d.turma_id
   where t.serie_id in (select cs.serie_id from coord_series cs where cs.usuario_id = usuario_corrente())
  union
  select d.id from diarios d join materias m on m.id = d.materia_id
   where m.area_id in (select ca.area_id from coord_areas ca where ca.usuario_id = usuario_corrente())
$$;
revoke all on function _diarios_coordenados() from public, anon;
grant execute on function _diarios_coordenados() to authenticated, service_role;

create or replace function listar_diarios(p_ano_letivo int default null, p_escopo text default 'meus')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ano   int  := coalesce(p_ano_letivo, ano_vigente());
  v_eu    uuid := usuario_corrente();
  v_tudo  boolean := (eh_admin() or eh_secretaria());   -- = os dois primeiros ramos de pode_ver()
begin
  return (
    with meus as (select at.diario_id from atribuicoes at where at.usuario_id = v_eu),
         coord as (select _diarios_coordenados() as diario_id)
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
             'meu', d.id in (select diario_id from meus))
           order by s.ordem, t.nome, a.ordem, m.ordem), '[]'::jsonb)
    from diarios d
    join turmas t   on t.id = d.turma_id and t.ativa
    join series s   on s.id = t.serie_id
    join materias m on m.id = d.materia_id
    join areas a    on a.id = m.area_id
    where d.ano_letivo = v_ano
      and case when p_escopo = 'todos'
               then (v_tudo or d.id in (select diario_id from meus) or d.id in (select diario_id from coord))
               else d.id in (select diario_id from meus) end
  );
end;
$$;

create or replace function entregas_bimestre(p_ano_letivo int, p_bimestre int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('diario_id', x.diario_id, 'acao', x.acao, 'em', x.created_at,
                                               'por', u.nome, 'pendencias', x.pendencias)), '[]'::jsonb)
  from (select distinct on (e.diario_id) e.* from entregas e join diarios d on d.id = e.diario_id
        where d.ano_letivo = p_ano_letivo and e.bimestre = p_bimestre
          and ((select eh_admin()) or e.diario_id in (select _diarios_coordenados()))
        order by e.diario_id, e.id desc) x
  left join usuarios u on u.id = x.autor_id;
$$;

-- acompanhamento: mesma saída, filtro de visibilidade em bloco
create or replace function acompanhamento(p_ano_letivo integer DEFAULT NULL::integer, p_bimestre integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ano   int := coalesce(p_ano_letivo, ano_vigente());
  v_admin boolean := eh_admin();
begin
  if not (v_admin or exists (select 1 from coord_series where usuario_id = usuario_corrente())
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
               'ultima', x.ultima,
               'aulas_previstas', x.aulas_previstas, 'chamadas', x.chamadas)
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
               (select count(*) from aulas_previstas(d.id) ap where ap.bimestre = p_bimestre and ap.data <= current_date) as aulas_previstas,
               (select count(distinct a.id) from aulas a join frequencia f on f.aula_id = a.id
                  where a.diario_id = d.id and a.bimestre = p_bimestre) as chamadas,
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
        where d.ano_letivo = v_ano and (v_admin or d.id in (select _diarios_coordenados()))
      ) x),
    'alertas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', al.id, 'tipo', al.tipo, 'mensagem', al.mensagem,
                                                   'diario_id', al.diario_id, 'lido', al.lido,
                                                   'autor', u.nome, 'quando', al.created_at)
                                order by al.created_at desc), '[]'::jsonb)
      from (select * from alertas_coordenacao ac
            where ac.bimestre = p_bimestre
              and ac.diario_id in (select d.id from diarios d where d.ano_letivo = v_ano)
              and (v_admin or ac.diario_id in (select _diarios_coordenados()))
            order by ac.created_at desc limit 50) al
      left join usuarios u on u.id = al.autor_id)
  );
end;
$function$;
