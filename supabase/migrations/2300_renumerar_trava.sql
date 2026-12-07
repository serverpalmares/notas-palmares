-- ============================================================
-- 2300_renumerar_trava.sql — Trava do "Renumerar chamada" (07/12/2026)
-- ============================================================
-- Regra (Jamys, 07/12):
--   • Renumerar refaz os números de chamada em ordem alfabética — só faz sentido
--     no começo do ano. Fica LIBERADO para Secretaria e Admin enquanto a turma não
--     tem movimento (nenhuma nota, ajuste, recuperação/conselho final, chamada ou
--     ocorrência lançada).
--   • Com movimento, TRAVA: só o Administrador renumera, digitando "RENUMERAR".
--   • Sempre há prévia (número atual → novo) e confirmação na tela.
--   • Aluno novo no meio do ano continua entrando com o próximo número (_proximo_numero).
-- Idempotente.
-- ============================================================

create or replace function turma_tem_movimento(p_turma_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matriculas m join turmas t on t.id = m.turma_id
    where m.turma_id = p_turma_id and m.ano_letivo = t.ano_letivo
      and (_matricula_tem_historico(m.id)
           or exists (select 1 from ajustes_anuais aa where aa.matricula_id = m.id)));
$$;

-- Nova numeração proposta (mesma regra de sempre: ativos primeiro, em ordem alfabética)
create or replace function _renumeracao_proposta(p_turma_id bigint)
returns table (matricula_id bigint, nome text, situacao text, atual int, novo int)
language sql stable security definer set search_path = public as $$
  select mat.id, al.nome, mat.situacao::text, mat.numero,
         (row_number() over (order by (mat.situacao <> 'ativo'), unaccent_nome(al.nome)))::int
  from matriculas mat join alunos al on al.id = mat.aluno_id join turmas t on t.id = mat.turma_id
  where mat.turma_id = p_turma_id and mat.ano_letivo = t.ano_letivo;
$$;

create or replace function renumerar_previa(p_turma_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_mov boolean;
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  v_mov := turma_tem_movimento(p_turma_id);
  return jsonb_build_object(
    'ok', true,
    'movimento', v_mov,
    'pode', not v_mov or eh_admin(),
    'exige_digitar', v_mov,
    'motivo', case when v_mov then 'A turma já tem notas ou chamadas lançadas.' end,
    'alunos', (select coalesce(jsonb_agg(jsonb_build_object('matricula_id', p.matricula_id, 'nome', p.nome,
                                 'situacao', p.situacao, 'atual', p.atual, 'novo', p.novo) order by p.novo), '[]'::jsonb)
               from _renumeracao_proposta(p_turma_id) p),
    'mudam', (select count(*) from _renumeracao_proposta(p_turma_id) p where p.atual is distinct from p.novo));
end;
$$;

drop function if exists renumerar_turma(bigint);

create or replace function renumerar_turma(p_turma_id bigint, p_confirmacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mov boolean;
  v_n int;
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  v_mov := turma_tem_movimento(p_turma_id);
  if v_mov and not eh_admin() then
    return jsonb_build_object('ok', false, 'erro',
      'Renumerar está travado: a turma já tem notas ou chamadas lançadas. Só o Administrador pode renumerar.');
  end if;
  if v_mov and upper(trim(coalesce(p_confirmacao, ''))) <> 'RENUMERAR' then
    return jsonb_build_object('ok', false, 'erro', 'Para renumerar uma turma com notas ou chamadas, digite RENUMERAR.');
  end if;
  update matriculas m set numero = p.novo
  from _renumeracao_proposta(p_turma_id) p
  where p.matricula_id = m.id and m.numero is distinct from p.novo;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'alterados', v_n);
end;
$$;

revoke execute on function turma_tem_movimento(bigint) from public, anon;
revoke execute on function _renumeracao_proposta(bigint) from public, anon, authenticated;
revoke execute on function renumerar_previa(bigint) from public, anon;
revoke execute on function renumerar_turma(bigint, text) from public, anon;
grant execute on function turma_tem_movimento(bigint) to authenticated;
grant execute on function renumerar_previa(bigint) to authenticated;
grant execute on function renumerar_turma(bigint, text) to authenticated;
