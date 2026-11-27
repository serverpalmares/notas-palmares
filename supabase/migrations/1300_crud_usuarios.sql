-- ============================================================
-- 1300_crud_usuarios.sql — CRUD de usuários (admin only)
-- ============================================================

-- Criar usuário
create or replace function criar_usuario(
  p_nome text,
  p_email text,
  p_perfil perfil_tipo
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_novo record;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  -- Validar campos
  if trim(p_nome) = '' then
    return jsonb_build_object('ok', false, 'erro', 'Nome é obrigatório');
  end if;

  if p_email !~ '^[^@]+@[^@]+\.[^@]+$' then
    return jsonb_build_object('ok', false, 'erro', 'Email inválido');
  end if;

  -- Verificar duplicata
  if exists (select 1 from usuarios where lower(email) = lower(p_email)) then
    return jsonb_build_object('ok', false, 'erro', 'Email já cadastrado');
  end if;

  insert into usuarios (nome, email, perfil)
  values (trim(p_nome), lower(trim(p_email)), p_perfil)
  returning * into v_novo;

  return jsonb_build_object(
    'ok', true,
    'usuario', jsonb_build_object(
      'id', v_novo.id, 'nome', v_novo.nome,
      'email', v_novo.email, 'perfil', v_novo.perfil,
      'ativo', v_novo.ativo
    )
  );
end;
$$;

-- Atualizar usuário
create or replace function atualizar_usuario(
  p_id uuid,
  p_nome text default null,
  p_email text default null,
  p_perfil perfil_tipo default null,
  p_ativo boolean default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_user record;
begin
  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  select * into v_user from usuarios where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado');
  end if;

  -- Não pode desativar a si mesmo
  if p_ativo = false and p_id = usuario_corrente() then
    return jsonb_build_object('ok', false, 'erro', 'Não é possível desativar a si mesmo');
  end if;

  -- Verificar duplicata de email se mudou
  if p_email is not null and lower(trim(p_email)) <> lower(v_user.email) then
    if exists (select 1 from usuarios where lower(email) = lower(trim(p_email)) and id <> p_id) then
      return jsonb_build_object('ok', false, 'erro', 'Email já cadastrado por outro usuário');
    end if;
  end if;

  update usuarios set
    nome   = coalesce(nullif(trim(p_nome), ''), nome),
    email  = coalesce(nullif(lower(trim(p_email)), ''), email),
    perfil = coalesce(p_perfil, perfil),
    ativo  = coalesce(p_ativo, ativo)
  where id = p_id;

  select * into v_user from usuarios where id = p_id;

  return jsonb_build_object(
    'ok', true,
    'usuario', jsonb_build_object(
      'id', v_user.id, 'nome', v_user.nome,
      'email', v_user.email, 'perfil', v_user.perfil,
      'ativo', v_user.ativo
    )
  );
end;
$$;

grant execute on function criar_usuario(text, text, perfil_tipo) to authenticated;
grant execute on function atualizar_usuario(uuid, text, text, perfil_tipo, boolean) to authenticated;
