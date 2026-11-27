-- ============================================================
-- 1500_admin_igual_v01.sql — Página de Administração igual à v0.1
-- ============================================================
-- 1. Prazo de lançamento por bimestre (coluna que existia na v0.1)
-- 2. Auditoria também das tabelas administrativas (como na v0.1)
-- 3. excluir_usuario(): remove atribuições/coordenações e o usuário;
--    se ele tiver histórico (notas, ajustes, auditoria...), apenas desativa
-- 4. admin_copiar_estrutura(): passa a criar também os 4 bimestres do novo ano
-- 5. Permissões de escrita (RLS continua decidindo quem pode)
-- Idempotente: pode ser executada mais de uma vez.
-- ============================================================

-- 1. Prazo de lançamento
alter table periodos add column if not exists prazo_lancamento date;

-- 2. Auditoria das tabelas administrativas
drop trigger if exists audit_usuarios on usuarios;
create trigger audit_usuarios after insert or update or delete on usuarios
  for each row execute function fn_auditoria();

drop trigger if exists audit_atribuicoes on atribuicoes;
create trigger audit_atribuicoes after insert or update or delete on atribuicoes
  for each row execute function fn_auditoria();

drop trigger if exists audit_coord_series on coord_series;
create trigger audit_coord_series after insert or update or delete on coord_series
  for each row execute function fn_auditoria();

drop trigger if exists audit_coord_areas on coord_areas;
create trigger audit_coord_areas after insert or update or delete on coord_areas
  for each row execute function fn_auditoria();

drop trigger if exists audit_periodos on periodos;
create trigger audit_periodos after insert or update or delete on periodos
  for each row execute function fn_auditoria();

drop trigger if exists audit_diarios on diarios;
create trigger audit_diarios after update on diarios
  for each row execute function fn_auditoria();

-- 3. Excluir usuário
create or replace function excluir_usuario(p_id uuid)
returns jsonb
language plpgsql
security definer
as $$
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;
  if p_id = usuario_corrente() then
    return jsonb_build_object('ok', false, 'erro', 'Não é possível excluir a si mesmo');
  end if;

  delete from atribuicoes  where usuario_id = p_id;
  delete from coord_series where usuario_id = p_id;
  delete from coord_areas  where usuario_id = p_id;

  begin
    delete from usuarios where id = p_id;
  exception when foreign_key_violation then
    update usuarios set ativo = false where id = p_id;
    return jsonb_build_object('ok', true, 'desativado', true);
  end;

  return jsonb_build_object('ok', true, 'desativado', false);
end;
$$;

grant execute on function excluir_usuario(uuid) to authenticated;

-- 4. Copiar estrutura + criar bimestres do novo ano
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

  insert into turmas (serie_id, nome, ano_letivo)
  select serie_id, nome, p_ano_destino
  from turmas
  where ano_letivo = p_ano_origem and ativa
  on conflict do nothing;
  get diagnostics v_turmas = ROW_COUNT;

  insert into diarios (turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas)
  select t_new.id, d.materia_id, p_ano_destino, d.peso_bimestral, d.peso_continuas
  from diarios d
  join turmas t_old on t_old.id = d.turma_id
  join turmas t_new on t_new.serie_id = t_old.serie_id
    and t_new.nome = t_old.nome
    and t_new.ano_letivo = p_ano_destino
  where d.ano_letivo = p_ano_origem
  on conflict do nothing;
  get diagnostics v_diarios = ROW_COUNT;

  insert into periodos (ano_letivo, bimestre, aberto)
  select p_ano_destino, b, true from generate_series(1, 4) b
  on conflict do nothing;

  return jsonb_build_object(
    'ok', true,
    'turmas_copiadas', v_turmas,
    'diarios_copiados', v_diarios
  );
end;
$$;

-- 5. Permissões de escrita (as políticas RLS continuam restringindo a admin)
grant insert, update, delete on usuarios, atribuicoes, coord_series, coord_areas to authenticated;
grant insert, update on periodos to authenticated;
grant update on diarios to authenticated;
grant select on auditoria, importacoes to authenticated;
