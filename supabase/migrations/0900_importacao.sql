-- ============================================================
-- 0900_importacao.sql — Funções de importação (service_role only)
-- ============================================================

-- ============================================================
-- importar_diario: importa notas de uma planilha para um diário
-- Chamada pelo Apps Script com service_role
-- ============================================================

create or replace function importar_diario(p_dados jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_diario_id bigint;
  v_bimestre int;
  v_pac jsonb;
  v_av jsonb;
  v_nota jsonb;
  v_pacote_id bigint;
  v_avaliacao_id bigint;
  v_total_notas int := 0;
begin
  v_diario_id := (p_dados->>'diario_id')::bigint;
  v_bimestre := (p_dados->>'bimestre')::int;

  -- Importar pacotes
  for v_pac in select * from jsonb_array_elements(p_dados->'pacotes') loop
    insert into pacotes (diario_id, bimestre, bloco, codigo, descricao, percentual)
    values (
      v_diario_id, v_bimestre,
      (v_pac->>'bloco')::bloco_tipo,
      v_pac->>'codigo',
      v_pac->>'descricao',
      (v_pac->>'percentual')::numeric
    )
    on conflict do nothing
    returning id into v_pacote_id;

    if v_pacote_id is null then
      select id into v_pacote_id from pacotes
      where diario_id = v_diario_id
        and bimestre = v_bimestre
        and codigo = v_pac->>'codigo';
    end if;

    -- Importar avaliações do pacote
    for v_av in select * from jsonb_array_elements(v_pac->'avaliacoes') loop
      insert into avaliacoes (diario_id, bimestre, pacote_id, nome, data, peso, ordem)
      values (
        v_diario_id, v_bimestre, v_pacote_id,
        v_av->>'nome',
        (v_av->>'data')::date,
        coalesce((v_av->>'peso')::int, 1),
        coalesce((v_av->>'ordem')::int, 0)
      )
      returning id into v_avaliacao_id;

      -- Importar notas da avaliação
      for v_nota in select * from jsonb_array_elements(v_av->'notas') loop
        insert into notas (avaliacao_id, matricula_id, valor)
        values (
          v_avaliacao_id,
          (v_nota->>'matricula_id')::bigint,
          case when v_nota->>'valor' is null or v_nota->>'valor' = ''
            then null
            else (v_nota->>'valor')::numeric
          end
        )
        on conflict (avaliacao_id, matricula_id) do update
        set valor = excluded.valor, updated_at = now();

        v_total_notas := v_total_notas + 1;
      end loop;
    end loop;
  end loop;

  -- Importar ajustes
  if p_dados->'ajustes' is not null then
    for v_nota in select * from jsonb_array_elements(p_dados->'ajustes') loop
      insert into ajustes (matricula_id, diario_id, bimestre, tipo, valor, justificativa, autor_id)
      values (
        (v_nota->>'matricula_id')::bigint,
        v_diario_id,
        v_bimestre,
        (v_nota->>'tipo')::ajuste_tipo,
        (v_nota->>'valor')::numeric,
        coalesce(v_nota->>'justificativa', 'Importado da planilha 2026'),
        coalesce(
          (select id from usuarios where perfil = 'administrador' limit 1),
          '00000000-0000-0000-0000-000000000000'::uuid
        )
      );
    end loop;
  end if;

  -- Registrar importação
  insert into importacoes (tipo, detalhes, total, importados)
  values (
    'diario',
    jsonb_build_object('diario_id', v_diario_id, 'bimestre', v_bimestre),
    v_total_notas,
    v_total_notas
  );

  return jsonb_build_object('ok', true, 'notas_importadas', v_total_notas);
end;
$$;

-- ============================================================
-- conferir_importacao: compara notas importadas com as planilhas
-- ============================================================

create or replace function conferir_importacao(p_diario_id bigint, p_bimestre int)
returns jsonb
language plpgsql
security definer
as $$
begin
  return jsonb_build_object(
    'ok', true,
    'diario_id', p_diario_id,
    'bimestre', p_bimestre,
    'totais', (
      select jsonb_build_object(
        'alunos', count(distinct n.matricula_id),
        'avaliacoes', count(distinct n.avaliacao_id),
        'notas_preenchidas', count(*) filter (where n.valor is not null),
        'notas_vazias', count(*) filter (where n.valor is null)
      )
      from notas n
      join avaliacoes av on av.id = n.avaliacao_id
      where av.diario_id = p_diario_id
        and av.bimestre = p_bimestre
    ),
    'medias', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', cm.matricula_id,
          'resultado', cm.resultado
        )
      ), '[]'::jsonb)
      from calc_medias(p_diario_id) cm
      where cm.bimestre = p_bimestre
    )
  );
end;
$$;
