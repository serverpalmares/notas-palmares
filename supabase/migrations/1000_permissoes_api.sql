-- ============================================================
-- 1000_permissoes_api.sql — Permissões explícitas para a API
-- ============================================================

-- Funções acessíveis por authenticated (staff)
grant execute on function meu_perfil() to authenticated;
grant execute on function listar_diarios(int) to authenticated;
grant execute on function carregar_diario(bigint, int) to authenticated;
grant execute on function salvar_notas(jsonb) to authenticated;
grant execute on function salvar_avaliacao(jsonb) to authenticated;
grant execute on function salvar_pacotes(jsonb) to authenticated;
grant execute on function salvar_ajuste(jsonb) to authenticated;
grant execute on function painel(int) to authenticated;
grant execute on function mapa_turma(bigint, int) to authenticated;
grant execute on function historico_aluno(bigint) to authenticated;
grant execute on function ativar_ver_como(perfil_tipo, bigint) to authenticated;
grant execute on function desativar_ver_como() to authenticated;
grant execute on function sync_alunos(jsonb) to authenticated;
grant execute on function gerar_aulas(bigint, int, int) to authenticated;
grant execute on function salvar_frequencia(bigint, jsonb) to authenticated;
grant execute on function salvar_registro_aula(jsonb) to authenticated;
grant execute on function solicitar_reabertura(bigint, text) to authenticated;
grant execute on function aprovar_reabertura(bigint, boolean) to authenticated;
grant execute on function admin_copiar_estrutura(int, int) to authenticated;

-- Funções acessíveis por anon (portal do aluno)
grant execute on function login_aluno(text, date) to anon;
grant execute on function validar_sessao_aluno(text) to anon;
grant execute on function boletim_aluno(bigint, int) to anon;

-- Funções acessíveis apenas por service_role (Apps Script)
grant execute on function importar_diario(jsonb) to service_role;
grant execute on function conferir_importacao(bigint, int) to service_role;

-- ============================================================
-- Garantir acesso de leitura nas tabelas essenciais
-- ============================================================

grant select on areas, series, turmas, materias, grade_curricular, diarios to authenticated;
grant select on alunos, matriculas to authenticated;
grant select on usuarios, atribuicoes, coord_series, coord_areas to authenticated;
grant select on periodos, pacotes, avaliacoes, notas, ajustes to authenticated;
grant select on calendario_letivo, quadro_aulas to authenticated;
grant select on aulas, frequencia, registro_aula, ocorrencias_aula to authenticated;
grant select on alertas_coordenacao to authenticated;
grant select on vw_frequencia_resumo, vw_frequencia_global to authenticated;

-- Escrita controlada pelas funções API (security definer)
grant insert, update on notas to authenticated;
grant insert on ajustes to authenticated;
grant insert, update on avaliacoes to authenticated;
grant insert, update on pacotes to authenticated;
grant insert, update on frequencia to authenticated;
grant insert, update on registro_aula to authenticated;
grant insert on ocorrencias_aula to authenticated;
grant insert on auditoria to authenticated;
grant update on alertas_coordenacao to authenticated;

-- Service role: acesso total (para importação e sync)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
