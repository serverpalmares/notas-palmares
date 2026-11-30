-- ============================================================
-- 2000_aulas_frequencia.sql — Lote 3 (30/11/2026): faltas e plano de aula
-- ============================================================
-- Calendário por exceções: de segunda a sexta, dentro das datas do bimestre,
-- todo dia é letivo, menos os marcados pela Secretaria (feriado, recesso, sem aula).
-- Dia letivo extra (ex.: sábado) = tipo 'aula' + "segue o horário de" (seg–sex).
-- Horário por turma (quadro_aulas): dia × nº da aula → diário (matéria).
-- Aulas previstas = dias letivos × horário. A aula vira registro (tabela aulas)
-- quando o professor salva chamada ou plano. Chamada: só Presente/Falta.
-- Plano de aula: conteúdo previsto, conteúdo dado, tarefa de casa.
-- Mesma regra de edição das notas: bimestre aberto → professor/coordenação/admin;
-- fechado → só a coordenação de série.
-- Idempotente.
-- ============================================================

alter table calendario_letivo add column if not exists horario_de int;
alter table calendario_letivo drop constraint if exists calendario_horario_de_ok;
alter table calendario_letivo add constraint calendario_horario_de_ok check (horario_de is null or horario_de between 1 and 5);
create unique index if not exists uq_aulas_slot on aulas(diario_id, data, horario);

drop trigger if exists audit_registro_aula on registro_aula;
create trigger audit_registro_aula after insert or update or delete on registro_aula
  for each row execute function fn_auditoria();
drop trigger if exists audit_quadro_aulas on quadro_aulas;
create trigger audit_quadro_aulas after insert or update or delete on quadro_aulas
  for each row execute function fn_auditoria();
drop trigger if exists audit_calendario on calendario_letivo;
create trigger audit_calendario after insert or update or delete on calendario_letivo
  for each row execute function fn_auditoria();

-- ------------------------------------------------------------
-- Dias letivos e aulas previstas
-- ------------------------------------------------------------
-- (data, dia_horario): dia_horario = qual dia da semana do horário vale naquela data
create or replace function dias_letivos(p_ano int, p_ini date, p_fim date)
returns table (data date, dia_horario int)
language sql stable security definer set search_path = public as $$
  select g::date, extract(isodow from g)::int
  from generate_series(p_ini, p_fim, interval '1 day') g
  where extract(isodow from g) between 1 and 5
    and not exists (select 1 from calendario_letivo c where c.ano_letivo = p_ano and c.data = g::date)
  union all
  select c.data, coalesce(c.horario_de, extract(isodow from c.data)::int)
  from calendario_letivo c
  where c.ano_letivo = p_ano and c.tipo = 'aula' and c.data between p_ini and p_fim
    and coalesce(c.horario_de, extract(isodow from c.data)::int) between 1 and 5;
$$;

create or replace function bimestre_da_data(p_ano int, p_data date)
returns int language sql stable security definer set search_path = public as $$
  select bimestre from periodos where ano_letivo = p_ano and p_data between inicio and fim order by bimestre limit 1;
$$;

create or replace function aulas_previstas(p_diario_id bigint)
returns table (data date, horario int, bimestre int)
language sql stable security definer set search_path = public as $$
  select dl.data, q.horario, p.bimestre
  from diarios d
  join periodos p on p.ano_letivo = d.ano_letivo and p.inicio is not null and p.fim is not null
  cross join lateral dias_letivos(d.ano_letivo, p.inicio, p.fim) dl
  join quadro_aulas q on q.turma_id = d.turma_id and q.ano_letivo = d.ano_letivo
                     and q.dia_semana = dl.dia_horario and q.diario_id = d.id
  where d.id = p_diario_id;
$$;

-- ------------------------------------------------------------
-- Professor: lista de aulas, chamada e plano
-- ------------------------------------------------------------
create or replace function diario_aulas(p_diario_id bigint, p_bimestre int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ano int;
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver este diário'); end if;
  select ano_letivo into v_ano from diarios where id = p_diario_id;
  return jsonb_build_object(
    'ok', true,
    'hoje', current_date,
    'periodo', (select jsonb_build_object('inicio', p.inicio, 'fim', p.fim, 'aberto', p.aberto)
                from periodos p where p.ano_letivo = v_ano and p.bimestre = p_bimestre),
    'pode_editar', pode_editar_notas(p_diario_id, p_bimestre),
    'tem_horario', exists (select 1 from quadro_aulas q join diarios d on d.id = p_diario_id
                           where q.diario_id = d.id and q.ano_letivo = d.ano_letivo),
    'aulas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'data', x.data, 'horario', x.horario, 'aula_id', a.id, 'prevista', x.prevista,
               'chamada', exists (select 1 from frequencia f where f.aula_id = a.id),
               'faltas', (select count(*) from frequencia f where f.aula_id = a.id and f.presenca = 'F'),
               'plano', exists (select 1 from registro_aula r where r.aula_id = a.id
                                and coalesce(r.conteudo_previsto, r.conteudo, r.tarefa) is not null))
             order by x.data, x.horario), '[]'::jsonb)
      from (select coalesce(pv.data, ex.data) as data, coalesce(pv.horario, ex.horario) as horario,
                   pv.data is not null as prevista
            from (select data, horario from aulas_previstas(p_diario_id) where bimestre = p_bimestre) pv
            full join (select data, horario from aulas where diario_id = p_diario_id and bimestre = p_bimestre) ex
              on ex.data = pv.data and ex.horario = pv.horario) x
      left join aulas a on a.diario_id = p_diario_id and a.data = x.data and a.horario = x.horario)
  );
end;
$$;

create or replace function aula_carregar(p_diario_id bigint, p_data date, p_horario int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_aula bigint; v_turma bigint; v_ano int; v_bim int;
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  select turma_id, ano_letivo into v_turma, v_ano from diarios where id = p_diario_id;
  v_bim := bimestre_da_data(v_ano, p_data);
  select id into v_aula from aulas where diario_id = p_diario_id and data = p_data and horario = p_horario;
  return jsonb_build_object(
    'ok', true,
    'bimestre', v_bim,
    'pode_editar', v_bim is not null and pode_editar_notas(p_diario_id, v_bim),
    'chamada_feita', exists (select 1 from frequencia where aula_id = v_aula),
    'alunos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'matricula_id', m.id, 'numero', m.numero, 'nome', al.nome, 'situacao', m.situacao,
                  'presenca', (select f.presenca from frequencia f where f.aula_id = v_aula and f.matricula_id = m.id))
                order by m.numero nulls last, al.nome), '[]'::jsonb)
               from matriculas m join alunos al on al.id = m.aluno_id
               where m.turma_id = v_turma and m.ano_letivo = v_ano
                 and (m.situacao = 'ativo' or exists (select 1 from frequencia f where f.aula_id = v_aula and f.matricula_id = m.id))),
    'plano', (select jsonb_build_object('previsto', r.conteudo_previsto, 'dado', r.conteudo, 'tarefa', r.tarefa,
                                        'por', u.nome, 'em', r.updated_at)
              from registro_aula r left join usuarios u on u.id = r.professor_id where r.aula_id = v_aula),
    'mesmo_dia', (select coalesce(jsonb_agg(h order by h), '[]'::jsonb) from (
                    select horario as h from aulas_previstas(p_diario_id) where data = p_data
                    union select horario from aulas where diario_id = p_diario_id and data = p_data) s)
  );
end;
$$;

-- Salva chamada (p_faltas = matrículas com falta; null = não mexe na chamada) e/ou plano (null = não mexe)
-- em uma ou mais aulas do mesmo dia (aulas seguidas da mesma matéria).
create or replace function aula_salvar(p_diario_id bigint, p_data date, p_horarios int[], p_faltas bigint[], p_plano jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_turma bigint; v_ano int; v_bim int; h int; v_aula bigint; v_eu uuid := usuario_corrente();
begin
  select turma_id, ano_letivo into v_turma, v_ano from diarios where id = p_diario_id;
  if v_turma is null then return jsonb_build_object('ok', false, 'erro', 'Diário não encontrado'); end if;
  v_bim := bimestre_da_data(v_ano, p_data);
  if v_bim is null then
    return jsonb_build_object('ok', false, 'erro', 'Esta data não está dentro de nenhum bimestre (confira as datas em Administração → Bimestres e prazos)');
  end if;
  if not pode_editar_notas(p_diario_id, v_bim) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para lançar neste diário (ou bimestre fechado)');
  end if;
  if p_faltas is not null and p_data > current_date then
    return jsonb_build_object('ok', false, 'erro', 'A chamada só pode ser feita no dia da aula ou depois');
  end if;
  if coalesce(array_length(p_horarios, 1), 0) = 0 then
    return jsonb_build_object('ok', false, 'erro', 'Informe a aula');
  end if;

  foreach h in array p_horarios loop
    insert into aulas (diario_id, data, horario, bimestre, status)
    values (p_diario_id, p_data, h, v_bim, 'realizada')
    on conflict (diario_id, data, horario) do update set bimestre = excluded.bimestre
    returning id into v_aula;

    if p_faltas is not null then
      insert into frequencia (aula_id, matricula_id, presenca, registrado_por, updated_at)
      select v_aula, m.id, case when m.id = any(p_faltas) then 'F'::presenca_tipo else 'P'::presenca_tipo end, v_eu, now()
      from matriculas m where m.turma_id = v_turma and m.ano_letivo = v_ano and m.situacao = 'ativo'
      on conflict (aula_id, matricula_id) do update
        set presenca = excluded.presenca, registrado_por = v_eu, updated_at = now()
        where frequencia.presenca is distinct from excluded.presenca;
    end if;

    if p_plano is not null then
      insert into registro_aula (aula_id, conteudo_previsto, conteudo, tarefa, professor_id, updated_at)
      values (v_aula, nullif(trim(p_plano->>'previsto'), ''), nullif(trim(p_plano->>'dado'), ''),
              nullif(trim(p_plano->>'tarefa'), ''), v_eu, now())
      on conflict (aula_id) do update set conteudo_previsto = excluded.conteudo_previsto, conteudo = excluded.conteudo,
        tarefa = excluded.tarefa, professor_id = v_eu, updated_at = now();
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'bimestre', v_bim);
end;
$$;

-- Frequência por aluno no diário (bimestre ou ano todo)
create or replace function diario_frequencia(p_diario_id bigint, p_bimestre int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver(p_diario_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  return jsonb_build_object('ok', true,
    'aulas_com_chamada', (select count(distinct a.id) from aulas a join frequencia f on f.aula_id = a.id
                          where a.diario_id = p_diario_id and (p_bimestre is null or a.bimestre = p_bimestre)),
    'alunos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'matricula_id', m.id, 'numero', m.numero, 'nome', al.nome, 'situacao', m.situacao,
                  'aulas', x.aulas, 'faltas', x.faltas,
                  'frequencia', case when x.aulas > 0 then round(100.0 * (x.aulas - x.faltas) / x.aulas, 1) end)
                order by m.numero nulls last, al.nome), '[]'::jsonb)
               from diarios d
               join matriculas m on m.turma_id = d.turma_id and m.ano_letivo = d.ano_letivo
               join alunos al on al.id = m.aluno_id
               cross join lateral (select count(f.id) as aulas, count(f.id) filter (where f.presenca = 'F') as faltas
                                   from aulas a join frequencia f on f.aula_id = a.id and f.matricula_id = m.id
                                   where a.diario_id = d.id and (p_bimestre is null or a.bimestre = p_bimestre)) x
               where d.id = p_diario_id));
end;
$$;

-- ------------------------------------------------------------
-- Secretaria: horário da turma e calendário
-- ------------------------------------------------------------
create or replace function quadro_turma(p_turma_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return jsonb_build_object('ok', true,
    'editar', (eh_admin() or eh_secretaria()) and not em_ver_como(),
    'diarios', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'materia', m.nome, 'area', a.nome)
                                          order by a.ordem, m.ordem), '[]'::jsonb)
                from diarios d join turmas t on t.id = d.turma_id join materias m on m.id = d.materia_id
                join areas a on a.id = m.area_id
                where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo),
    'aulas', (select coalesce(jsonb_agg(jsonb_build_array(q.dia_semana, q.horario, q.diario_id)), '[]'::jsonb)
              from quadro_aulas q join turmas t on t.id = q.turma_id
              where q.turma_id = p_turma_id and q.ano_letivo = t.ano_letivo));
end;
$$;

create or replace function quadro_definir(p_turma_id bigint, p_dia int, p_horario int, p_diario_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ano int;
begin
  if not (eh_admin() or eh_secretaria()) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  if p_dia not between 1 and 5 or p_horario not between 1 and 12 then
    return jsonb_build_object('ok', false, 'erro', 'Dia ou aula inválidos');
  end if;
  select ano_letivo into v_ano from turmas where id = p_turma_id;
  if p_diario_id is null then
    delete from quadro_aulas where turma_id = p_turma_id and ano_letivo = v_ano and dia_semana = p_dia and horario = p_horario;
    return jsonb_build_object('ok', true);
  end if;
  if not exists (select 1 from diarios where id = p_diario_id and turma_id = p_turma_id and ano_letivo = v_ano) then
    return jsonb_build_object('ok', false, 'erro', 'Matéria não pertence a esta turma');
  end if;
  insert into quadro_aulas (turma_id, dia_semana, horario, diario_id, ano_letivo)
  values (p_turma_id, p_dia, p_horario, p_diario_id, v_ano)
  on conflict (turma_id, dia_semana, horario, ano_letivo) do update set diario_id = excluded.diario_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function calendario_ano(p_ano int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return jsonb_build_object('ok', true,
    'editar', (eh_admin() or eh_secretaria()) and not em_ver_como(),
    'periodos', (select coalesce(jsonb_agg(jsonb_build_object('bimestre', p.bimestre, 'inicio', p.inicio, 'fim', p.fim,
                   'dias_letivos', case when p.inicio is not null and p.fim is not null
                                        then (select count(*) from dias_letivos(p_ano, p.inicio, p.fim)) end)
                   order by p.bimestre), '[]'::jsonb)
                 from periodos p where p.ano_letivo = p_ano),
    'excecoes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'data', c.data, 'tipo', c.tipo,
                   'descricao', c.descricao, 'horario_de', c.horario_de) order by c.data), '[]'::jsonb)
                 from calendario_letivo c where c.ano_letivo = p_ano));
end;
$$;

create or replace function calendario_definir(p_ano int, p_data date, p_tipo text, p_descricao text, p_horario_de int)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not (eh_admin() or eh_secretaria()) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  if p_tipo not in ('aula', 'feriado', 'recesso', 'reuniao', 'conselho', 'evento', 'compensacao', 'prova') then
    return jsonb_build_object('ok', false, 'erro', 'Tipo inválido');
  end if;
  if p_tipo = 'aula' and (p_horario_de is null or p_horario_de not between 1 and 5) then
    return jsonb_build_object('ok', false, 'erro', 'Escolha qual horário (segunda a sexta) vale no dia letivo extra');
  end if;
  if extract(year from p_data)::int <> p_ano then
    return jsonb_build_object('ok', false, 'erro', 'A data precisa ser do ano letivo selecionado');
  end if;
  insert into calendario_letivo (ano_letivo, data, tipo, descricao, horario_de)
  values (p_ano, p_data, p_tipo, nullif(trim(p_descricao), ''), case when p_tipo = 'aula' then p_horario_de end)
  on conflict (ano_letivo, data) do update set tipo = excluded.tipo, descricao = excluded.descricao, horario_de = excluded.horario_de;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function calendario_remover(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not (eh_admin() or eh_secretaria()) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  delete from calendario_letivo where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;


-- ------------------------------------------------------------
-- Faltas no boletim e chamadas no acompanhamento
-- ------------------------------------------------------------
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
               'bimestres_com_nota', (select count(c.media_final) from calc_bimestre(d.id, null) c
                                      where c.matricula_id = v_m.id))
             order by ar.ordem, mt.ordem), '[]'::jsonb)
      from diarios d join materias mt on mt.id = d.materia_id join areas ar on ar.id = mt.area_id
      where d.turma_id = v_m.turma_id and d.ano_letivo = v_m.ano_letivo
        and (v_tudo or eh_professor_do(d.id)))
  );
end;
$$;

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
-- Permissões
-- ------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['diario_aulas(bigint,int)', 'aula_carregar(bigint,date,int)', 'aula_salvar(bigint,date,int[],bigint[],jsonb)',
                           'diario_frequencia(bigint,int)', 'quadro_turma(bigint)', 'quadro_definir(bigint,int,int,bigint)',
                           'calendario_ano(int)', 'calendario_definir(int,date,text,text,int)', 'calendario_remover(bigint)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function aulas_previstas(bigint) from public, anon, authenticated;
revoke execute on function dias_letivos(int, date, date) from public, anon, authenticated;
