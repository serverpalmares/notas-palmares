-- ============================================================
-- 1200_ver_como_por_usuario.sql — "Ver como" por ID de usuário
-- ============================================================
-- O frontend envia o UUID do usuário-alvo; a função resolve
-- perfil_alvo a partir da tabela usuarios.

-- Nova sobrecarga: aceita UUID do usuário-alvo
create or replace function ativar_ver_como(p_usuario_alvo_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_admin_id uuid;
  v_alvo record;
begin
  v_admin_id := usuario_corrente();

  if not eh_admin() then
    return jsonb_build_object('ok', false, 'erro', 'Apenas administradores');
  end if;

  -- Buscar usuário-alvo
  select * into v_alvo from usuarios
  where id = p_usuario_alvo_id and ativo = true;

  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado ou inativo');
  end if;

  -- Não pode emular a si mesmo
  if v_alvo.id = v_admin_id then
    return jsonb_build_object('ok', false, 'erro', 'Não é possível ver como você mesmo');
  end if;

  -- Encerrar sessão anterior
  update ver_como set fim = now()
  where admin_id = v_admin_id and fim is null;

  -- Iniciar nova sessão (registrada na auditoria via trigger)
  insert into ver_como (admin_id, perfil_alvo, referencia_id)
  values (v_admin_id, v_alvo.perfil, null);

  return jsonb_build_object(
    'ok', true,
    'perfil', v_alvo.perfil,
    'nome', v_alvo.nome,
    'email', v_alvo.email
  );
end;
$$;

-- Atualizar meu_perfil para incluir nome do alvo no ver_como
create or replace function meu_perfil()
returns jsonb
language plpgsql
security definer
as $$
declare
  v_user record;
  v_ver_como record;
  v_alvo_nome text;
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

    -- Buscar nome legível do perfil-alvo
    if v_ver_como.id is not null then
      v_alvo_nome := case v_ver_como.perfil_alvo
        when 'professor' then 'Professor'
        when 'coordenador_serie' then 'Coordenador de Série'
        when 'coordenador_area' then 'Coordenador de Área'
        when 'secretaria' then 'Secretaria'
        when 'administrador' then 'Administrador'
        else v_ver_como.perfil_alvo::text
      end;
    end if;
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
        'nome', v_alvo_nome,
        'referencia_id', v_ver_como.referencia_id,
        'inicio', v_ver_como.inicio
      ) else null end
  );
end;
$$;

-- Conceder permissão para a nova sobrecarga
grant execute on function ativar_ver_como(uuid) to authenticated;
