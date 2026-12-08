-- ============================================================
-- 2401_restaura_acessos_authenticated.sql — corrige a 2400 (aplicada em produção em 08/12/2026)
--
-- Em produção o role authenticated só tinha EXECUTE nas funções via PUBLIC (não por grant direto),
-- então o REVOKE FROM PUBLIC da 2400 também fechou helpers usados por RLS e storage
-- (eh_admin, pode_ver, usuario_corrente, usuario_real...). Esta migration restaura o acesso de
-- authenticated e service_role, mantendo FECHADAS as internas (calc_*, aulas_previstas, dias_letivos,
-- _pendencias_entrega, _renumeracao_proposta, rls_auto_enable) e as 7 legadas, e anon sem nada.
--
-- IMPORTANTE para migrations futuras: com a 2400 as funções novas NÃO ficam mais abertas ao PUBLIC;
-- o ALTER DEFAULT PRIVILEGES abaixo faz authenticated e service_role receberem EXECUTE automaticamente.
-- ============================================================
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  loop
    if r.proname not in ('_pendencias_entrega','_renumeracao_proposta','aulas_previstas','calc_anual','calc_bimestre',
                         'calc_medias','calc_medias_anuais','dias_letivos','rls_auto_enable') then
      if r.proname not in ('importar_diario','conferir_importacao','sincronizar_diarios','boletim_aluno',
                           'historico_aluno','login_aluno','validar_sessao_aluno') then
        execute format('grant execute on function %s to authenticated', r.f);
      end if;
      execute format('grant execute on function %s to service_role', r.f);
    end if;
  end loop;
end $$;

-- funções futuras: authenticated e service_role podem executar; visitante (anon) e PUBLIC não
alter default privileges in schema public grant execute on functions to authenticated, service_role;
