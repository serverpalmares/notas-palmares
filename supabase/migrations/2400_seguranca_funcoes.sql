-- ============================================================
-- 2400_seguranca_funcoes.sql — fecha funções expostas a visitantes (anon)
--
-- Problema: o Postgres concede EXECUTE a PUBLIC em toda função nova; as migrations
-- 0900/1000 só faziam GRANT ao service_role e nunca REVOKE, então importar_diario,
-- boletim_aluno, historico_aluno, sincronizar_diarios etc. ficaram chamáveis sem login.
--
-- Esta migration SÓ RETIRA acesso (não concede nada a authenticated), para não reabrir
-- funções internas que já eram bloqueadas (calc_*, aulas_previstas, dias_letivos...).
-- Aplicada em produção em 08/12/2026.
-- ============================================================

-- 1) Legado que a interface web não usa: só service_role (Apps Script / manutenção)
do $$
declare f text;
begin
  foreach f in array array[
    'importar_diario(jsonb)',
    'conferir_importacao(bigint, integer)',
    'sincronizar_diarios(bigint, integer)',
    'boletim_aluno(bigint, integer)',
    'historico_aluno(bigint)',
    'login_aluno(text, date)',
    'validar_sessao_aluno(text)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke all on function public.%s from public, anon, authenticated', f);
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;

-- 2) Nenhuma função do schema public é chamável por visitante sem login
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', r.f);
  end loop;
end $$;

-- 3) Funções criadas daqui para frente também nascem fechadas ao visitante
alter default privileges in schema public revoke execute on functions from public, anon;

-- 4) Defesa em profundidade: o visitante não precisa de privilégio nenhum nas tabelas
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- 5) SECURITY DEFINER sem search_path fixo: fixa (evita sequestro de nomes por objetos em outro schema)
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, extensions', r.f);
  end loop;
end $$;
