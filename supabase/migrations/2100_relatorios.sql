-- ============================================================
-- 2100_relatorios.sql — Relatórios em planilha/PDF (30/11/2026)
-- ============================================================
-- Regra (Jamys, 30/11):
--   • Relatórios da Secretaria (alunos por turma, ficha do aluno, responsáveis por turma,
--     notas e carômetro): Secretaria e Administrador.
--   • Boletim do aluno e boletim da turma (mapa): coordenação também exporta
--     (dados já vêm de boletim_matricula / mapa_turma / mapa_turma_todos).
-- 1. relatorio_alunos(ano, turmas[]) — alunos + matrícula + cadastro + responsáveis.
-- 2. exportacoes — registro de quem exportou o quê (dados pessoais / LGPD).
-- Idempotente.
-- ============================================================

create or replace function pode_exportar_relatorios()
returns boolean language sql stable security definer set search_path = public as $$
  select eh_admin() or eh_secretaria();
$$;

-- ------------------------------------------------------------
-- 1. Dados dos relatórios de alunos
-- ------------------------------------------------------------
create or replace function relatorio_alunos(p_ano int default null, p_turma_ids bigint[] default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ano int := coalesce(p_ano, ano_vigente());
begin
  if not pode_exportar_relatorios() then
    return jsonb_build_object('ok', false, 'erro', 'Relatórios disponíveis para a Secretaria e a Administração');
  end if;

  return jsonb_build_object(
    'ok', true,
    'ano', v_ano,
    'turmas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'serie', s.nome, 'serie_ordem', s.ordem, 'nome', t.nome, 'ativa', t.ativa,
               'turmas_na_serie', (select count(*) from turmas t2
                                   where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa))
             order by s.ordem, t.nome), '[]'::jsonb)
      from turmas t join series s on s.id = t.serie_id
      where t.ano_letivo = v_ano and (p_turma_ids is null or t.id = any(p_turma_ids))),
    'alunos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'matricula_id', m.id, 'aluno_id', a.id, 'turma_id', m.turma_id,
               'numero', m.numero, 'situacao', m.situacao, 'data_situacao', m.data_situacao,
               'nome', a.nome, 'nome_social', dd.nome_social, 'ra', a.ra, 'cpf', a.cpf,
               'nascimento', a.nascimento, 'sexo', dd.sexo, 'foto_path', a.foto_path,
               'responsaveis', (
                 select coalesce(jsonb_agg(jsonb_build_object(
                          'papel', r.papel, 'nome', r.nome, 'parentesco', r.parentesco, 'email', r.email,
                          'telefone', r.telefone, 'telefone2', r.telefone2,
                          'cep', r.cep, 'logradouro', r.logradouro, 'numero', r.numero,
                          'complemento', r.complemento, 'bairro', r.bairro, 'cidade', r.cidade, 'uf', r.uf,
                          'endereco_do_aluno', r.endereco_do_aluno,
                          'financeiro', r.responsavel_financeiro, 'pedagogico', r.responsavel_pedagogico)
                        order by case r.papel when 'pai' then 1 when 'mae' then 2 else 3 end), '[]'::jsonb)
                 from responsaveis r where r.aluno_id = a.id and r.papel is not null))
             order by s.ordem, t.nome, (m.situacao <> 'ativo'), m.numero nulls last, a.nome), '[]'::jsonb)
      from matriculas m
      join alunos a on a.id = m.aluno_id
      join turmas t on t.id = m.turma_id
      join series s on s.id = t.serie_id
      left join alunos_dados dd on dd.aluno_id = a.id
      where m.ano_letivo = v_ano and (p_turma_ids is null or m.turma_id = any(p_turma_ids)))
  );
end;
$$;

-- ------------------------------------------------------------
-- 2. Registro das exportações (quem, quando, o quê)
-- ------------------------------------------------------------
create table if not exists exportacoes (
  id          bigint generated always as identity primary key,
  usuario_id  uuid references usuarios(id),     -- quem estava logado (usuário real)
  como_id     uuid references usuarios(id),     -- perfil em uso (diferente no "Ver como")
  tipo        text not null,                    -- alunos | ficha | responsaveis | notas | carometro | boletim_aluno | boletim_turma
  formato     text not null check (formato in ('pdf', 'xlsx')),
  detalhe     jsonb,
  created_at  timestamptz not null default now()
);
alter table exportacoes enable row level security;
drop policy if exists exportacoes_admin_select on exportacoes;
create policy exportacoes_admin_select on exportacoes for select to authenticated using (eh_admin());
revoke all on exportacoes from anon;
revoke insert, update, delete on exportacoes from authenticated;
grant select on exportacoes to authenticated;   -- RLS: só o admin lê

create or replace function registrar_exportacao(p_tipo text, p_formato text, p_detalhe jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
begin
  if usuario_real() is null then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não identificado');
  end if;
  v_ok := case
    when p_tipo in ('alunos', 'ficha', 'responsaveis', 'notas', 'carometro') then pode_exportar_relatorios()
    when p_tipo in ('boletim_aluno', 'boletim_turma') then pode_exportar_relatorios() or eh_coordenacao()
    else false end;
  if not v_ok then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para exportar este relatório');
  end if;
  if p_formato not in ('pdf', 'xlsx') then
    return jsonb_build_object('ok', false, 'erro', 'Formato inválido');
  end if;
  insert into exportacoes (usuario_id, como_id, tipo, formato, detalhe)
  values (usuario_real(), usuario_corrente(), p_tipo, p_formato, p_detalhe);
  return jsonb_build_object('ok', true);
end;
$$;

-- "Ver como" bloqueia gravações por gatilho; exportar é leitura, então o registro
-- continua sendo gravado (com usuario_id = admin real e como_id = pessoa simulada).

-- ------------------------------------------------------------
-- 3. Correção: meu_perfil() falhava para quem não é administrador
--    ("record v_vc is not assigned yet") — professor, coordenação e
--    secretaria ficavam presos em "Carregando perfil...".
-- ------------------------------------------------------------
create or replace function meu_perfil()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_user record;
  v_vc   record;
  v_ver  jsonb;          -- só preenchido no "Ver como" do administrador
begin
  select * into v_user from usuarios where id = usuario_real();
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Usuário não cadastrado');
  end if;

  if v_user.perfil = 'administrador' then
    select vc.inicio, u.id, u.nome, u.email, u.perfil into v_vc
    from ver_como vc join usuarios u on u.id = vc.usuario_alvo_id
    where vc.admin_id = v_user.id and vc.fim is null
    order by vc.inicio desc limit 1;
    if found then
      v_ver := jsonb_build_object('usuario_id', v_vc.id, 'nome', v_vc.nome, 'email', v_vc.email,
                                  'perfil', v_vc.perfil, 'inicio', v_vc.inicio);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_user.id,
    'email', v_user.email,
    'nome', v_user.nome,
    'perfil', v_user.perfil,
    'ano_vigente', ano_vigente(),
    'anos', (select coalesce(jsonb_agg(x.ano order by x.ano desc), '[]'::jsonb)
             from (select distinct ano_letivo as ano from turmas) x),
    'ver_como', v_ver
  );
end;
$$;

-- ------------------------------------------------------------
-- Permissões
-- ------------------------------------------------------------
revoke execute on function pode_exportar_relatorios() from public, anon;
revoke execute on function relatorio_alunos(int, bigint[]) from public, anon;
revoke execute on function registrar_exportacao(text, text, jsonb) from public, anon;
grant execute on function pode_exportar_relatorios() to authenticated;
grant execute on function relatorio_alunos(int, bigint[]) to authenticated;
grant execute on function registrar_exportacao(text, text, jsonb) to authenticated;
