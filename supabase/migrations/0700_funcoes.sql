-- ============================================================
-- 0700_funcoes.sql — Funções da API (chamadas pelo frontend)
-- ============================================================

-- ============================================================
-- meu_perfil: retorna perfil do usuário logado
-- ============================================================

create or replace function meu_perfil()
returns jsonb
language plpgsql
security definer
as $$
declare
  v_user record;
  v_ver_como record;
begin
  select * into v_user from usuarios
  where id = usuario_corrente();

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não cadastrado');
  end if;

  -- Checar se admin está em modo "ver como"
  if v_user.perfil = 'administrador' then
    select * into v_ver_como from ver_como
    where admin_id = v_user.id and fim is null
    order by inicio desc limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_user.id,
    'email', v_user.email,
    'nome', v_user.nome,
    'perfil', v_user.perfil,
    'ver_como', case when v_ver_como.id is not null
      then jsonb_build_object(
        'perfil', v_ver_como.perfil_alvo,
        'referencia_id', v_ver_como.referencia_id,
        'inicio', v_ver_como.inicio
      ) else null end
  );
end;
$$;

-- ============================================================
-- listar_diarios: diários visíveis pelo usuário
-- ============================================================

create or replace function listar_diarios(p_ano_letivo int default null)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ano int;
begin
  v_ano := coalesce(p_ano_letivo, extract(year from current_date)::int);

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'turma', t.nome,
        'serie', s.nome,
        'segmento', s.segmento,
        'materia', m.nome,
        'area', a.nome,
        'peso_bimestral', d.peso_bimestral,
        'peso_continuas', d.peso_continuas
      )
      order by s.ordem, t.nome, a.ordem, m.ordem
    ), '[]'::jsonb)
    from diarios d
    join turmas t on t.id = d.turma_id
    join series s on s.id = t.serie_id
    join materias m on m.id = d.materia_id
    join areas a on a.id = m.area_id
    where d.ano_letivo = v_ano
      and pode_ver(d.id)
  );
end;
$$;

-- ============================================================
-- carregar_diario: dados completos de um diário
-- ============================================================

create or replace function carregar_diario(p_diario_id bigint, p_bimestre int default null)
returns jsonb
language plpgsql
security definer
as $$
begin
  if not pode_ver(p_diario_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  return jsonb_build_object(
    'ok', true,
    'diario', (
      select jsonb_build_object(
        'id', d.id, 'turma', t.nome, 'serie', s.nome,
        'materia', m.nome, 'area', a.nome,
        'peso_bimestral', d.peso_bimestral,
        'peso_continuas', d.peso_continuas
      )
      from diarios d
      join turmas t on t.id = d.turma_id
      join series s on s.id = t.serie_id
      join materias m on m.id = d.materia_id
      join areas a on a.id = m.area_id
      where d.id = p_diario_id
    ),
    'alunos', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', mat.id,
          'aluno_id', al.id,
          'numero', mat.numero,
          'nome', al.nome,
          'ra', al.ra,
          'situacao', mat.situacao
        )
        order by mat.numero, al.nome
      ), '[]'::jsonb)
      from matriculas mat
      join alunos al on al.id = mat.aluno_id
      join diarios d on d.turma_id = mat.turma_id and d.ano_letivo = mat.ano_letivo
      where d.id = p_diario_id
    ),
    'pacotes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'bimestre', p.bimestre, 'bloco', p.bloco,
          'codigo', p.codigo, 'descricao', p.descricao,
          'percentual', p.percentual
        )
        order by p.bimestre, p.bloco, p.codigo
      ), '[]'::jsonb)
      from pacotes p
      where p.diario_id = p_diario_id
        and (p_bimestre is null or p.bimestre = p_bimestre)
    ),
    'avaliacoes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', av.id, 'bimestre', av.bimestre,
          'pacote_id', av.pacote_id, 'nome', av.nome,
          'data', av.data, 'peso', av.peso, 'ordem', av.ordem
        )
        order by av.bimestre, av.ordem
      ), '[]'::jsonb)
      from avaliacoes av
      where av.diario_id = p_diario_id
        and (p_bimestre is null or av.bimestre = p_bimestre)
    ),
    'notas', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', n.id, 'avaliacao_id', n.avaliacao_id,
          'matricula_id', n.matricula_id, 'valor', n.valor,
          'updated_at', n.updated_at
        )
      ), '[]'::jsonb)
      from notas n
      join avaliacoes av on av.id = n.avaliacao_id
      where av.diario_id = p_diario_id
        and (p_bimestre is null or av.bimestre = p_bimestre)
    ),
    'ajustes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', aj.id, 'matricula_id', aj.matricula_id,
          'bimestre', aj.bimestre, 'tipo', aj.tipo,
          'valor', aj.valor, 'justificativa', aj.justificativa,
          'autor_id', aj.autor_id, 'created_at', aj.created_at
        )
        order by aj.bimestre, aj.tipo
      ), '[]'::jsonb)
      from ajustes aj
      where aj.diario_id = p_diario_id
        and (p_bimestre is null or aj.bimestre = p_bimestre)
    ),
    'medias', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', cm.matricula_id,
          'bimestre', cm.bimestre,
          'media_bimestral', cm.media_bimestral,
          'media_continuas', cm.media_continuas,
          'media_base', cm.media_base,
          'recuperacao', cm.recuperacao,
          'conselho', cm.conselho,
          'acrescimo', cm.acrescimo,
          'bonus', cm.bonus,
          'resultado', cm.resultado
        )
      ), '[]'::jsonb)
      from calc_medias(p_diario_id) cm
      where p_bimestre is null or cm.bimestre = p_bimestre
    )
  );
end;
$$;

-- ============================================================
-- salvar_notas: salva lote de notas (concurrency check)
-- ============================================================

create or replace function salvar_notas(p_notas jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_nota jsonb;
  v_avaliacao record;
  v_existente record;
  v_total int := 0;
  v_conflitos jsonb := '[]'::jsonb;
begin
  for v_nota in select * from jsonb_array_elements(p_notas) loop
    -- Verificar permissão
    select av.*, d.id as diario_id into v_avaliacao
    from avaliacoes av
    join diarios d on d.id = av.diario_id
    where av.id = (v_nota->>'avaliacao_id')::bigint;

    if not pode_lancar(v_avaliacao.diario_id) then
      continue;
    end if;

    -- Verificar período aberto
    if not exists (
      select 1 from periodos
      where ano_letivo = extract(year from current_date)
        and bimestre = v_avaliacao.bimestre
        and aberto = true
    ) then
      -- Precisa de reabertura com justificativa
      continue;
    end if;

    -- Concurrency check (optimistic locking)
    select * into v_existente
    from notas
    where avaliacao_id = (v_nota->>'avaliacao_id')::bigint
      and matricula_id = (v_nota->>'matricula_id')::bigint;

    if found and v_nota->>'updated_at' is not null then
      if v_existente.updated_at > (v_nota->>'updated_at')::timestamptz then
        v_conflitos := v_conflitos || jsonb_build_object(
          'avaliacao_id', v_nota->>'avaliacao_id',
          'matricula_id', v_nota->>'matricula_id',
          'valor_servidor', v_existente.valor
        );
        continue;
      end if;
    end if;

    -- Upsert
    insert into notas (avaliacao_id, matricula_id, valor, updated_at)
    values (
      (v_nota->>'avaliacao_id')::bigint,
      (v_nota->>'matricula_id')::bigint,
      case when v_nota->>'valor' = '' or v_nota->>'valor' is null
        then null
        else (v_nota->>'valor')::numeric
      end,
      now()
    )
    on conflict (avaliacao_id, matricula_id) do update
    set valor = excluded.valor,
        updated_at = now();

    v_total := v_total + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'salvos', v_total,
    'conflitos', v_conflitos
  );
end;
$$;

-- ============================================================
-- salvar_avaliacao: cria/edita avaliação
-- ============================================================

create or replace function salvar_avaliacao(p_avaliacao jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_id bigint;
begin
  if not pode_lancar((p_avaliacao->>'diario_id')::bigint) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  if p_avaliacao->>'id' is not null then
    update avaliacoes set
      nome = p_avaliacao->>'nome',
      data = (p_avaliacao->>'data')::date,
      peso = (p_avaliacao->>'peso')::int,
      ordem = coalesce((p_avaliacao->>'ordem')::int, ordem)
    where id = (p_avaliacao->>'id')::bigint
    returning id into v_id;
  else
    insert into avaliacoes (diario_id, bimestre, pacote_id, nome, data, peso, ordem)
    values (
      (p_avaliacao->>'diario_id')::bigint,
      (p_avaliacao->>'bimestre')::int,
      (p_avaliacao->>'pacote_id')::bigint,
      p_avaliacao->>'nome',
      (p_avaliacao->>'data')::date,
      coalesce((p_avaliacao->>'peso')::int, 1),
      coalesce((p_avaliacao->>'ordem')::int, 0)
    )
    returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ============================================================
-- salvar_pacotes: define pacotes de um diário/bimestre
-- ============================================================

create or replace function salvar_pacotes(p_pacotes jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_pac jsonb;
  v_id bigint;
begin
  for v_pac in select * from jsonb_array_elements(p_pacotes) loop
    if not pode_lancar((v_pac->>'diario_id')::bigint)
       and not eh_coord_do((v_pac->>'diario_id')::bigint) then
      continue;
    end if;

    if v_pac->>'id' is not null then
      update pacotes set
        descricao = v_pac->>'descricao',
        percentual = (v_pac->>'percentual')::numeric
      where id = (v_pac->>'id')::bigint;
    else
      insert into pacotes (diario_id, bimestre, bloco, codigo, descricao, percentual)
      values (
        (v_pac->>'diario_id')::bigint,
        (v_pac->>'bimestre')::int,
        (v_pac->>'bloco')::bloco_tipo,
        v_pac->>'codigo',
        v_pac->>'descricao',
        (v_pac->>'percentual')::numeric
      );
    end if;
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- salvar_ajuste: registra ajuste (recuperação, conselho, etc.)
-- ============================================================

create or replace function salvar_ajuste(p_ajuste jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_tipo ajuste_tipo;
  v_id bigint;
begin
  v_tipo := (p_ajuste->>'tipo')::ajuste_tipo;

  -- Acréscimo: professor pode; Bônus/Conselho/Recuperação: coordenação+
  if v_tipo = 'acrescimo' then
    if not pode_lancar((p_ajuste->>'diario_id')::bigint) then
      return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
    end if;
    -- Validar range 0.1–0.9
    if (p_ajuste->>'valor')::numeric not between 0.1 and 0.9 then
      return jsonb_build_object('ok', false, 'erro', 'Acréscimo deve ser entre 0,1 e 0,9');
    end if;
  elsif v_tipo = 'bonus' then
    if not (eh_admin() or eh_coord_do((p_ajuste->>'diario_id')::bigint)) then
      return jsonb_build_object('ok', false, 'erro', 'Apenas coordenação/admin');
    end if;
    if (p_ajuste->>'valor')::numeric not between 0 and 10 then
      return jsonb_build_object('ok', false, 'erro', 'Bônus máximo é 10 pontos');
    end if;
    if p_ajuste->>'justificativa' is null or p_ajuste->>'justificativa' = '' then
      return jsonb_build_object('ok', false, 'erro', 'Bônus exige justificativa');
    end if;
  else
    if not (eh_admin() or eh_coord_do((p_ajuste->>'diario_id')::bigint)) then
      return jsonb_build_object('ok', false, 'erro', 'Apenas coordenação/admin');
    end if;
  end if;

  insert into ajustes (matricula_id, diario_id, bimestre, tipo, valor, justificativa, autor_id)
  values (
    (p_ajuste->>'matricula_id')::bigint,
    (p_ajuste->>'diario_id')::bigint,
    (p_ajuste->>'bimestre')::int,
    v_tipo,
    (p_ajuste->>'valor')::numeric,
    p_ajuste->>'justificativa',
    usuario_corrente()
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ============================================================
-- painel: visão geral da coordenação/admin
-- ============================================================

create or replace function painel(p_ano_letivo int default null)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ano int;
begin
  v_ano := coalesce(p_ano_letivo, extract(year from current_date)::int);

  return jsonb_build_object(
    'ok', true,
    'series', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', s.id, 'nome', s.nome, 'segmento', s.segmento,
          'turmas', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'id', t.id, 'nome', t.nome,
                'alunos_ativos', (
                  select count(*) from matriculas m
                  where m.turma_id = t.id and m.ano_letivo = v_ano and m.situacao = 'ativo'
                ),
                'diarios', (
                  select count(*) from diarios d where d.turma_id = t.id and d.ano_letivo = v_ano
                )
              )
            ), '[]'::jsonb)
            from turmas t where t.serie_id = s.id and t.ano_letivo = v_ano and t.ativa
          )
        )
        order by s.ordem
      ), '[]'::jsonb)
      from series s
    ),
    'periodos', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'bimestre', p.bimestre, 'inicio', p.inicio,
          'fim', p.fim, 'aberto', p.aberto
        ) order by p.bimestre
      ), '[]'::jsonb)
      from periodos p where p.ano_letivo = v_ano
    ),
    'totais', jsonb_build_object(
      'alunos_ativos', (
        select count(distinct m.aluno_id) from matriculas m
        where m.ano_letivo = v_ano and m.situacao = 'ativo'
      ),
      'professores', (
        select count(*) from usuarios where perfil = 'professor' and ativo
      ),
      'diarios', (
        select count(*) from diarios where ano_letivo = v_ano
      )
    )
  );
end;
$$;

-- ============================================================
-- mapa_turma: todas as médias de uma turma
-- ============================================================

create or replace function mapa_turma(p_turma_id bigint, p_bimestre int default null)
returns jsonb
language plpgsql
security definer
as $$
begin
  return jsonb_build_object(
    'ok', true,
    'turma', (
      select jsonb_build_object('id', t.id, 'nome', s.nome || ' ' || t.nome)
      from turmas t join series s on s.id = t.serie_id
      where t.id = p_turma_id
    ),
    'alunos', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', m.id,
          'nome', a.nome,
          'numero', m.numero,
          'materias', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'diario_id', d.id,
                'materia', mat.nome,
                'medias', (
                  select coalesce(jsonb_agg(
                    jsonb_build_object(
                      'bimestre', cm.bimestre,
                      'resultado', cm.resultado
                    )
                  ), '[]'::jsonb)
                  from calc_medias(d.id) cm
                  where cm.matricula_id = m.id
                    and (p_bimestre is null or cm.bimestre = p_bimestre)
                ),
                'media_anual', (
                  select r.media_anual from calc_medias_anuais(d.id) r
                  where r.matricula_id = m.id limit 1
                )
              )
              order by (select ar.ordem from areas ar join materias mt on mt.area_id = ar.id where mt.id = d.materia_id),
                       (select mt.ordem from materias mt where mt.id = d.materia_id)
            ), '[]'::jsonb)
            from diarios d
            join materias mat on mat.id = d.materia_id
            where d.turma_id = p_turma_id
              and d.ano_letivo = m.ano_letivo
          )
        )
        order by m.numero, a.nome
      ), '[]'::jsonb)
      from matriculas m
      join alunos a on a.id = m.aluno_id
      where m.turma_id = p_turma_id
        and m.situacao = 'ativo'
    )
  );
end;
$$;

-- ============================================================
-- historico_aluno: todo histórico de notas e ajustes de um aluno
-- ============================================================

create or replace function historico_aluno(p_aluno_id bigint)
returns jsonb
language plpgsql
security definer
as $$
begin
  return jsonb_build_object(
    'ok', true,
    'aluno', (select jsonb_build_object('id', id, 'nome', nome, 'ra', ra) from alunos where id = p_aluno_id),
    'matriculas', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'ano_letivo', m.ano_letivo,
          'turma', t.nome,
          'serie', s.nome,
          'situacao', m.situacao,
          'numero', m.numero
        )
        order by m.ano_letivo desc
      ), '[]'::jsonb)
      from matriculas m
      join turmas t on t.id = m.turma_id
      join series s on s.id = t.serie_id
      where m.aluno_id = p_aluno_id
    )
  );
end;
$$;

-- ============================================================
-- ver_como: admin emula outro perfil (read-only)
-- ============================================================

create or replace function ativar_ver_como(p_perfil perfil_tipo, p_referencia_id bigint default null)
returns jsonb
language plpgsql
security definer
as $$
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  -- Encerrar sessão anterior
  update ver_como set fim = now()
  where admin_id = usuario_corrente() and fim is null;

  -- Iniciar nova (registrada na auditoria via trigger)
  insert into ver_como (admin_id, perfil_alvo, referencia_id)
  values (usuario_corrente(), p_perfil, p_referencia_id);

  return jsonb_build_object('ok', true, 'perfil', p_perfil);
end;
$$;

create or replace function desativar_ver_como()
returns jsonb
language plpgsql
security definer
as $$
begin
  update ver_como set fim = now()
  where admin_id = usuario_corrente() and fim is null;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- Funções de Secretaria: gestão de alunos e matrículas
-- ============================================================

create or replace function sync_alunos(p_alunos jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_al jsonb;
  v_aluno_id bigint;
  v_total int := 0;
begin
  if not (eh_admin() or eh_secretaria()) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  for v_al in select * from jsonb_array_elements(p_alunos) loop
    -- Upsert aluno por RA
    insert into alunos (nome, ra)
    values (v_al->>'nome', v_al->>'ra')
    on conflict (ra) do update set nome = excluded.nome
    returning id into v_aluno_id;

    -- Upsert matrícula
    if v_al->>'turma_id' is not null then
      insert into matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
      values (
        v_aluno_id,
        (v_al->>'turma_id')::bigint,
        coalesce((v_al->>'ano_letivo')::int, extract(year from current_date)::int),
        (v_al->>'numero')::int,
        coalesce((v_al->>'situacao')::situacao_matricula, 'ativo')
      )
      on conflict (aluno_id, turma_id, ano_letivo) do update
      set numero = excluded.numero,
          situacao = excluded.situacao;
    end if;

    v_total := v_total + 1;
  end loop;

  return jsonb_build_object('ok', true, 'sincronizados', v_total);
end;
$$;

-- ============================================================
-- Funções do Diário de Classe
-- ============================================================

-- Gerar aulas a partir do calendário + quadro
create or replace function gerar_aulas(
  p_turma_id bigint,
  p_bimestre int,
  p_ano_letivo int default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ano int;
  v_periodo record;
  v_total int := 0;
begin
  if not (eh_admin() or eh_secretaria()) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  v_ano := coalesce(p_ano_letivo, extract(year from current_date)::int);

  -- Buscar período
  select * into v_periodo from periodos
  where ano_letivo = v_ano and bimestre = p_bimestre;

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Período não encontrado');
  end if;

  -- Para cada dia letivo no período, gerar aulas do quadro
  insert into aulas (diario_id, data, horario, bimestre)
  select
    qa.diario_id,
    cl.data,
    qa.horario,
    p_bimestre
  from calendario_letivo cl
  join quadro_aulas qa on qa.turma_id = p_turma_id
    and qa.dia_semana = extract(isodow from cl.data)::int
    and qa.ano_letivo = v_ano
  where cl.ano_letivo = v_ano
    and cl.tipo = 'aula'
    and cl.data between v_periodo.inicio and v_periodo.fim
    and not exists (
      select 1 from aulas a
      where a.diario_id = qa.diario_id
        and a.data = cl.data
        and a.horario = qa.horario
    )
  on conflict do nothing;

  get diagnostics v_total = ROW_COUNT;

  return jsonb_build_object('ok', true, 'aulas_geradas', v_total);
end;
$$;

-- Salvar frequência (chamada do professor)
create or replace function salvar_frequencia(p_aula_id bigint, p_frequencia jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_aula record;
  v_freq jsonb;
  v_total int := 0;
begin
  select a.*, d.id as did from aulas a
  join diarios d on d.id = a.diario_id
  where a.id = p_aula_id
  into v_aula;

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Aula não encontrada');
  end if;

  if not (eh_admin() or eh_professor_do(v_aula.did)) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  -- Marcar aula como realizada
  update aulas set status = 'realizada' where id = p_aula_id;

  -- Upsert frequência
  for v_freq in select * from jsonb_array_elements(p_frequencia) loop
    insert into frequencia (aula_id, matricula_id, presenca, observacao, registrado_por)
    values (
      p_aula_id,
      (v_freq->>'matricula_id')::bigint,
      coalesce((v_freq->>'presenca')::presenca_tipo, 'P'),
      v_freq->>'observacao',
      usuario_corrente()
    )
    on conflict (aula_id, matricula_id) do update
    set presenca = excluded.presenca,
        observacao = excluded.observacao,
        registrado_por = excluded.registrado_por,
        updated_at = now();

    v_total := v_total + 1;
  end loop;

  return jsonb_build_object('ok', true, 'registros', v_total);
end;
$$;

-- Salvar registro da aula
create or replace function salvar_registro_aula(p_registro jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_aula record;
  v_id bigint;
begin
  select a.*, d.id as did from aulas a
  join diarios d on d.id = a.diario_id
  where a.id = (p_registro->>'aula_id')::bigint
  into v_aula;

  if not (eh_admin() or eh_professor_do(v_aula.did)) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  insert into registro_aula (aula_id, conteudo, conteudo_previsto, atividades, tarefa, observacoes, professor_id)
  values (
    (p_registro->>'aula_id')::bigint,
    p_registro->>'conteudo',
    p_registro->>'conteudo_previsto',
    p_registro->>'atividades',
    p_registro->>'tarefa',
    p_registro->>'observacoes',
    usuario_corrente()
  )
  on conflict (aula_id) do update
  set conteudo = excluded.conteudo,
      conteudo_previsto = excluded.conteudo_previsto,
      atividades = excluded.atividades,
      tarefa = excluded.tarefa,
      observacoes = excluded.observacoes,
      professor_id = excluded.professor_id,
      updated_at = now()
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ============================================================
-- admin_copiar_estrutura: copia estrutura de um ano para outro
-- ============================================================

create or replace function admin_copiar_estrutura(p_ano_origem int, p_ano_destino int)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_turmas int := 0;
  v_diarios int := 0;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  -- Copiar turmas
  insert into turmas (serie_id, nome, ano_letivo)
  select serie_id, nome, p_ano_destino
  from turmas
  where ano_letivo = p_ano_origem and ativa
  on conflict do nothing;
  get diagnostics v_turmas = ROW_COUNT;

  -- Copiar diários (mesmos pesos)
  insert into diarios (turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas)
  select
    t_new.id, d.materia_id, p_ano_destino,
    d.peso_bimestral, d.peso_continuas
  from diarios d
  join turmas t_old on t_old.id = d.turma_id
  join turmas t_new on t_new.serie_id = t_old.serie_id
    and t_new.nome = t_old.nome
    and t_new.ano_letivo = p_ano_destino
  where d.ano_letivo = p_ano_origem
  on conflict do nothing;
  get diagnostics v_diarios = ROW_COUNT;

  return jsonb_build_object(
    'ok', true,
    'turmas_copiadas', v_turmas,
    'diarios_copiados', v_diarios
  );
end;
$$;
