-- ============================================================
-- 0500_seguranca.sql — Funções de permissão, RLS, triggers de auditoria
-- ============================================================

-- ============================================================
-- Funções auxiliares de permissão
-- ============================================================

-- Usuário corrente (staff via Google auth)
create or replace function usuario_corrente()
returns uuid
language sql
stable
security definer
as $$
  select id from usuarios
  where email = (auth.jwt() ->> 'email')
    and ativo = true;
$$;

-- É administrador?
create or replace function eh_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from usuarios
    where id = usuario_corrente()
      and perfil = 'administrador'
  );
$$;

-- É secretaria?
create or replace function eh_secretaria()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from usuarios
    where id = usuario_corrente()
      and perfil = 'secretaria'
  );
$$;

-- É professor do diário?
create or replace function eh_professor_do(p_diario_id bigint)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from atribuicoes
    where usuario_id = usuario_corrente()
      and diario_id = p_diario_id
  );
$$;

-- É coordenador do diário? (série ou área)
create or replace function eh_coord_do(p_diario_id bigint)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from coord_series cs
    join diarios d on d.id = p_diario_id
    join turmas t on t.id = d.turma_id
    where cs.usuario_id = usuario_corrente()
      and cs.serie_id = t.serie_id
  ) or exists (
    select 1 from coord_areas ca
    join diarios d on d.id = p_diario_id
    join materias m on m.id = d.materia_id
    where ca.usuario_id = usuario_corrente()
      and ca.area_id = m.area_id
  );
$$;

-- Pode lançar nota no diário?
create or replace function pode_lancar(p_diario_id bigint)
returns boolean
language sql
stable
security definer
as $$
  select eh_admin() or eh_professor_do(p_diario_id);
$$;

-- Pode ver o diário?
create or replace function pode_ver(p_diario_id bigint)
returns boolean
language sql
stable
security definer
as $$
  select eh_admin() or eh_secretaria()
    or eh_professor_do(p_diario_id)
    or eh_coord_do(p_diario_id);
$$;

-- ============================================================
-- RLS (Row Level Security) em todas as tabelas
-- ============================================================

alter table areas enable row level security;
alter table series enable row level security;
alter table turmas enable row level security;
alter table materias enable row level security;
alter table grade_curricular enable row level security;
alter table diarios enable row level security;
alter table alunos enable row level security;
alter table matriculas enable row level security;
alter table usuarios enable row level security;
alter table atribuicoes enable row level security;
alter table coord_series enable row level security;
alter table coord_areas enable row level security;
alter table ver_como enable row level security;
alter table periodos enable row level security;
alter table pacotes enable row level security;
alter table avaliacoes enable row level security;
alter table notas enable row level security;
alter table ajustes enable row level security;
alter table auditoria enable row level security;
alter table importacoes enable row level security;
alter table alunos_dados enable row level security;
alter table responsaveis enable row level security;
alter table contatos_emergencia enable row level security;
alter table autorizados_retirada enable row level security;
alter table calendario_letivo enable row level security;
alter table quadro_aulas enable row level security;
alter table historico_escolar enable row level security;
alter table aulas enable row level security;
alter table frequencia enable row level security;
alter table registro_aula enable row level security;
alter table ocorrencias_aula enable row level security;
alter table sessoes_aluno enable row level security;

-- ============================================================
-- Políticas: Estrutura acadêmica (todos autenticados lêem)
-- ============================================================

create policy "areas_select" on areas for select to authenticated
  using (true);
create policy "areas_admin" on areas for all to authenticated
  using (eh_admin()) with check (eh_admin());

create policy "series_select" on series for select to authenticated
  using (true);
create policy "series_admin" on series for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "turmas_select" on turmas for select to authenticated
  using (true);
create policy "turmas_manage" on turmas for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "materias_select" on materias for select to authenticated
  using (true);
create policy "materias_admin" on materias for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "grade_select" on grade_curricular for select to authenticated
  using (true);
create policy "grade_manage" on grade_curricular for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "diarios_select" on diarios for select to authenticated
  using (pode_ver(id));
create policy "diarios_admin" on diarios for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

-- ============================================================
-- Políticas: Alunos e matrículas
-- ============================================================

create policy "alunos_select" on alunos for select to authenticated
  using (true);
create policy "alunos_manage" on alunos for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "matriculas_select" on matriculas for select to authenticated
  using (true);
create policy "matriculas_manage" on matriculas for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

-- ============================================================
-- Políticas: Dados pessoais (apenas admin + secretaria)
-- Professor NÃO acessa dados sensíveis
-- ============================================================

create policy "alunos_dados_access" on alunos_dados for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "responsaveis_access" on responsaveis for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "contatos_access" on contatos_emergencia for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "autorizados_access" on autorizados_retirada for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "historico_access" on historico_escolar for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

-- ============================================================
-- Políticas: Usuários e permissões
-- ============================================================

create policy "usuarios_select" on usuarios for select to authenticated
  using (true);
create policy "usuarios_admin" on usuarios for all to authenticated
  using (eh_admin()) with check (eh_admin());

create policy "atribuicoes_select" on atribuicoes for select to authenticated
  using (true);
create policy "atribuicoes_admin" on atribuicoes for all to authenticated
  using (eh_admin()) with check (eh_admin());

create policy "coord_series_select" on coord_series for select to authenticated
  using (true);
create policy "coord_series_admin" on coord_series for all to authenticated
  using (eh_admin()) with check (eh_admin());

create policy "coord_areas_select" on coord_areas for select to authenticated
  using (true);
create policy "coord_areas_admin" on coord_areas for all to authenticated
  using (eh_admin()) with check (eh_admin());

-- ============================================================
-- Políticas: Ver como (read-only, apenas admin)
-- ============================================================

create policy "ver_como_admin" on ver_como for all to authenticated
  using (eh_admin()) with check (eh_admin());

-- ============================================================
-- Políticas: Períodos, pacotes, avaliações, notas, ajustes
-- ============================================================

create policy "periodos_select" on periodos for select to authenticated
  using (true);
create policy "periodos_admin" on periodos for all to authenticated
  using (eh_admin()) with check (eh_admin());

create policy "pacotes_select" on pacotes for select to authenticated
  using (pode_ver(diario_id));
create policy "pacotes_manage" on pacotes for all to authenticated
  using (pode_lancar(diario_id) or eh_coord_do(diario_id))
  with check (pode_lancar(diario_id) or eh_coord_do(diario_id));

create policy "avaliacoes_select" on avaliacoes for select to authenticated
  using (pode_ver(diario_id));
create policy "avaliacoes_manage" on avaliacoes for all to authenticated
  using (pode_lancar(diario_id)) with check (pode_lancar(diario_id));

create policy "notas_select" on notas for select to authenticated
  using (true); -- filtrado via joins
create policy "notas_manage" on notas for all to authenticated
  using (true) with check (true); -- controlado pelas funções API

create policy "ajustes_select" on ajustes for select to authenticated
  using (pode_ver(diario_id));
create policy "ajustes_manage" on ajustes for all to authenticated
  using (eh_admin() or eh_coord_do(diario_id))
  with check (eh_admin() or eh_coord_do(diario_id));

-- ============================================================
-- Políticas: Calendário e quadro de aulas
-- ============================================================

create policy "calendario_select" on calendario_letivo for select to authenticated
  using (true);
create policy "calendario_manage" on calendario_letivo for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "quadro_select" on quadro_aulas for select to authenticated
  using (true);
create policy "quadro_manage" on quadro_aulas for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

-- ============================================================
-- Políticas: Diário de classe (aulas, frequência, registro)
-- ============================================================

create policy "aulas_select" on aulas for select to authenticated
  using (pode_ver(diario_id));
create policy "aulas_manage" on aulas for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

create policy "frequencia_select" on frequencia for select to authenticated
  using (true);
create policy "frequencia_manage" on frequencia for insert to authenticated
  with check (true); -- controlado pela função API
create policy "frequencia_update" on frequencia for update to authenticated
  using (true) with check (true); -- controlado pela função API

create policy "registro_aula_select" on registro_aula for select to authenticated
  using (true);
create policy "registro_aula_manage" on registro_aula for all to authenticated
  using (true) with check (true); -- controlado pela função API

create policy "ocorrencias_select" on ocorrencias_aula for select to authenticated
  using (true);
create policy "ocorrencias_manage" on ocorrencias_aula for all to authenticated
  using (true) with check (true);

-- ============================================================
-- Políticas: Auditoria (append-only: somente INSERT)
-- ============================================================

create policy "auditoria_select" on auditoria for select to authenticated
  using (eh_admin());
create policy "auditoria_insert" on auditoria for insert to authenticated
  with check (true);
-- SEM policy de UPDATE ou DELETE = append-only

-- ============================================================
-- Políticas: Importações
-- ============================================================

create policy "importacoes_select" on importacoes for select to authenticated
  using (eh_admin());
create policy "importacoes_insert" on importacoes for insert to authenticated
  with check (eh_admin());

-- ============================================================
-- Políticas: Sessões aluno (service_role only via funções)
-- ============================================================

create policy "sessoes_service" on sessoes_aluno for all to service_role
  using (true) with check (true);

-- ============================================================
-- Trigger genérico de auditoria
-- ============================================================

create or replace function fn_auditoria()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id)
  values (
    TG_TABLE_NAME,
    coalesce(NEW.id, OLD.id)::text,
    TG_OP::operacao_tipo,
    case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) end,
    case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) end,
    usuario_corrente()
  );
  return coalesce(NEW, OLD);
end;
$$;

-- Aplicar auditoria nas tabelas principais
create trigger audit_notas after insert or update or delete on notas
  for each row execute function fn_auditoria();

create trigger audit_ajustes after insert or update or delete on ajustes
  for each row execute function fn_auditoria();

create trigger audit_avaliacoes after insert or update or delete on avaliacoes
  for each row execute function fn_auditoria();

create trigger audit_pacotes after insert or update or delete on pacotes
  for each row execute function fn_auditoria();

create trigger audit_matriculas after insert or update or delete on matriculas
  for each row execute function fn_auditoria();

create trigger audit_frequencia after insert or update or delete on frequencia
  for each row execute function fn_auditoria();

create trigger audit_ver_como after insert on ver_como
  for each row execute function fn_auditoria();
