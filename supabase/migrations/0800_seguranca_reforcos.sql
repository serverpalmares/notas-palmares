-- ============================================================
-- 0800_seguranca_reforcos.sql — Reforços de segurança aprovados
-- ============================================================

-- ============================================================
-- 1. Alertas para a coordenação
-- Alteração após fechamento, bônus, mudanças em massa
-- ============================================================

create table alertas_coordenacao (
  id           bigint generated always as identity primary key,
  tipo         text not null check (tipo in (
    'alteracao_pos_fechamento', 'bonus_registrado',
    'mudanca_massa', 'reabertura_periodo',
    'nota_abaixo_minimo', 'frequencia_critica'
  )),
  mensagem     text not null,
  diario_id    bigint references diarios(id),
  serie_id     bigint references series(id),
  area_id      bigint references areas(id),
  bimestre     int,
  dados        jsonb,                     -- detalhes do alerta
  autor_id     uuid references usuarios(id),
  lido         boolean not null default false,
  lido_por     uuid references usuarios(id),
  lido_em      timestamptz,
  created_at   timestamptz not null default now()
);

create index idx_alertas_nao_lidos on alertas_coordenacao(created_at)
  where lido = false;

alter table alertas_coordenacao enable row level security;

create policy "alertas_select" on alertas_coordenacao for select to authenticated
  using (eh_admin() or eh_secretaria()
    or (serie_id is not null and exists (
      select 1 from coord_series cs where cs.usuario_id = usuario_corrente() and cs.serie_id = alertas_coordenacao.serie_id
    ))
    or (area_id is not null and exists (
      select 1 from coord_areas ca where ca.usuario_id = usuario_corrente() and ca.area_id = alertas_coordenacao.area_id
    ))
  );

create policy "alertas_update" on alertas_coordenacao for update to authenticated
  using (true) with check (true);

-- Função para gerar alerta
create or replace function gerar_alerta(
  p_tipo text,
  p_mensagem text,
  p_diario_id bigint default null,
  p_bimestre int default null,
  p_dados jsonb default null
)
returns void
language plpgsql
security definer
as $$
declare
  v_serie_id bigint;
  v_area_id bigint;
begin
  if p_diario_id is not null then
    select t.serie_id, m.area_id
    into v_serie_id, v_area_id
    from diarios d
    join turmas t on t.id = d.turma_id
    join materias m on m.id = d.materia_id
    where d.id = p_diario_id;
  end if;

  insert into alertas_coordenacao (tipo, mensagem, diario_id, serie_id, area_id, bimestre, dados, autor_id)
  values (p_tipo, p_mensagem, p_diario_id, v_serie_id, v_area_id, p_bimestre, p_dados, usuario_corrente());
end;
$$;

-- ============================================================
-- 2. Reabertura de bimestre com justificativa
-- Precisa de aprovação de segundo admin ou justificativa
-- ============================================================

create table reaberturas_periodo (
  id              bigint generated always as identity primary key,
  periodo_id      bigint not null references periodos(id),
  solicitante_id  uuid not null references usuarios(id),
  justificativa   text not null,
  aprovador_id    uuid references usuarios(id),
  status          text not null default 'pendente' check (status in ('pendente', 'aprovada', 'rejeitada')),
  aprovado_em     timestamptz,
  created_at      timestamptz not null default now()
);

alter table reaberturas_periodo enable row level security;

create policy "reaberturas_access" on reaberturas_periodo for all to authenticated
  using (eh_admin()) with check (eh_admin());

-- Função para solicitar reabertura
create or replace function solicitar_reabertura(
  p_periodo_id bigint,
  p_justificativa text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_id bigint;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  insert into reaberturas_periodo (periodo_id, solicitante_id, justificativa)
  values (p_periodo_id, usuario_corrente(), p_justificativa)
  returning id into v_id;

  -- Gerar alerta
  perform gerar_alerta(
    'reabertura_periodo',
    'Solicitação de reabertura de período: ' || p_justificativa,
    null, null,
    jsonb_build_object('reabertura_id', v_id, 'periodo_id', p_periodo_id)
  );

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Função para aprovar reabertura (precisa ser OUTRO admin)
create or replace function aprovar_reabertura(p_reabertura_id bigint, p_aprovado boolean)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_reabertura record;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  select * into v_reabertura from reaberturas_periodo
  where id = p_reabertura_id and status = 'pendente';

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Solicitação não encontrada ou já processada');
  end if;

  -- Não pode aprovar a própria solicitação
  if v_reabertura.solicitante_id = usuario_corrente() then
    return jsonb_build_object('ok', false, 'erro', 'Não é possível aprovar a própria solicitação');
  end if;

  update reaberturas_periodo
  set status = case when p_aprovado then 'aprovada' else 'rejeitada' end,
      aprovador_id = usuario_corrente(),
      aprovado_em = now()
  where id = p_reabertura_id;

  -- Se aprovado, reabrir o período
  if p_aprovado then
    update periodos set aberto = true
    where id = v_reabertura.periodo_id;
  end if;

  return jsonb_build_object('ok', true, 'status', case when p_aprovado then 'aprovada' else 'rejeitada' end);
end;
$$;

-- ============================================================
-- 3. Trigger: alerta automático ao registrar bônus
-- ============================================================

create or replace function fn_alerta_bonus()
returns trigger
language plpgsql
security definer
as $$
begin
  if NEW.tipo = 'bonus' then
    perform gerar_alerta(
      'bonus_registrado',
      'Bônus de ' || NEW.valor || ' pontos registrado',
      NEW.diario_id,
      NEW.bimestre,
      jsonb_build_object(
        'matricula_id', NEW.matricula_id,
        'valor', NEW.valor,
        'justificativa', NEW.justificativa
      )
    );
  end if;
  return NEW;
end;
$$;

create trigger alerta_bonus after insert on ajustes
  for each row execute function fn_alerta_bonus();

-- ============================================================
-- 4. Somente Google para staff (rejeitar sessões não-Google)
-- ============================================================

create or replace function verificar_provider_google()
returns void
language plpgsql
security definer
as $$
declare
  v_provider text;
begin
  v_provider := coalesce(
    current_setting('request.jwt.claims', true)::jsonb -> 'app_metadata' ->> 'provider',
    ''
  );
  if v_provider <> 'google' and v_provider <> '' then
    raise exception 'Apenas login via Google é permitido para funcionários';
  end if;
end;
$$;
