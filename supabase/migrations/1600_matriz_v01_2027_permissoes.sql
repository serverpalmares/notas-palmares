-- ============================================================
-- 1600_matriz_v01_2027_permissoes.sql
-- ============================================================
-- 1. Áreas e matérias iguais à v0.1 (matérias só da v0.2 ficam inativas)
-- 2. Matriz curricular 2027 = matriz da v0.1; turmas, bimestres e diários
--    de 2027 (alunos promovidos: 1º ano com 1 turma, 2º ano com 2...)
-- 3. Pesos das Diretrizes 2026 nos diários; só o Administrador altera pesos
-- 4. Diários acompanham a matriz e as turmas automaticamente
-- 5. Bimestre fechado: só a coordenação de série corrige notas/ajustes
-- 6. Atribuições: Administrador + Secretaria
-- 7. Funções da Secretaria: incluir, mover e excluir aluno; fechar/juntar
--    turma; renumerar chamada
-- Sem dados pessoais (alunos e e-mails são carregados à parte).
-- ============================================================

-- ---------- 1. Áreas e matérias (nomes da v0.1) ----------
update areas set nome = 'Ciência da Natureza' where nome = 'Ciências da Natureza';
update areas set nome = 'Ciência Humanas'     where nome = 'Ciências Humanas';
update areas set nome = 'Ed. Física'          where nome = 'Educação Física';

drop table if exists _v01_materias;
create temp table _v01_materias (nome text, area text);
insert into _v01_materias values
  ('Artes', 'Linguagens'),
  ('Artes integradas', 'Linguagens'),
  ('Biologia', 'Ciência da Natureza'),
  ('Business Lab - Projetos, Mercado e Negócios', 'Linguagens'),
  ('Ciências Humanas', 'Ciência Humanas'),
  ('Ciências da Natureza', 'Ciência da Natureza'),
  ('Educação Física', 'Ed. Física'),
  ('Filosofia', 'Ciência Humanas'),
  ('Física', 'Ciência da Natureza'),
  ('Geografia', 'Ciência Humanas'),
  ('História', 'Ciência Humanas'),
  ('Inglês', 'Inglês'),
  ('Língua Portuguesa', 'Linguagens'),
  ('Língua Portuguesa (Escrita)', 'Linguagens'),
  ('Língua Portuguesa (Leitura)', 'Linguagens'),
  ('Língua Portuguesa (Língua)', 'Linguagens'),
  ('Língua Portuguesa - Língua e Leitura', 'Linguagens'),
  ('Matemática', 'Matemática'),
  ('Matemática - Geometria', 'Matemática'),
  ('Matemática - Números e Álgebra', 'Matemática'),
  ('Matemática - Álgebra', 'Matemática'),
  ('Música', 'Linguagens'),
  ('Química', 'Ciência da Natureza'),
  ('Sociologia: Ética, Cidadania e Atualidades', 'Ciência Humanas'),
  ('Tecnologia e suas aplicações', 'Tecnologia');

insert into materias (nome, area_id, ativa)
select v.nome, a.id, true from _v01_materias v join areas a on a.nome = v.area
on conflict (nome) do update set area_id = excluded.area_id, ativa = true;

update materias set ativa = false where nome not in (select nome from _v01_materias);

update materias m set ordem = x.ord from (
  select id, row_number() over (partition by area_id order by nome) as ord from materias
) x where x.id = m.id;

-- ---------- funções auxiliares ----------
create or replace function peso_padrao(p_serie_id bigint, p_materia_id bigint, p_ano int)
returns numeric language sql stable security definer as $$
  select coalesce((
    select d.peso_bimestral from diarios d join turmas t on t.id = d.turma_id
    where t.serie_id = p_serie_id and d.materia_id = p_materia_id and d.ano_letivo <= p_ano
    order by d.ano_letivo desc, d.id limit 1), 0);
$$;

-- Cria os diários que faltam (turma ativa × matriz) e remove os que saíram
-- da matriz, desde que não tenham avaliações/aulas.
create or replace function sincronizar_diarios(p_serie_id bigint, p_ano int)
returns void language plpgsql security definer as $$
declare r record;
begin
  insert into diarios (turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas)
  select t.id, g.materia_id, p_ano, pp.pb, 1 - pp.pb
  from turmas t
  join grade_curricular g on g.serie_id = t.serie_id and g.ano_letivo = t.ano_letivo and g.ativa
  cross join lateral (select peso_padrao(t.serie_id, g.materia_id, p_ano) as pb) pp
  where t.serie_id = p_serie_id and t.ano_letivo = p_ano and t.ativa
  on conflict do nothing;

  for r in
    select d.id from diarios d join turmas t on t.id = d.turma_id
    where t.serie_id = p_serie_id and d.ano_letivo = p_ano
      and not exists (select 1 from grade_curricular g
                      where g.serie_id = t.serie_id and g.ano_letivo = p_ano
                        and g.materia_id = d.materia_id and g.ativa)
  loop
    begin
      delete from atribuicoes where diario_id = r.id;
      delete from diarios where id = r.id;
    exception when foreign_key_violation then null;  -- tem avaliações/aulas: mantém
    end;
  end loop;
end;
$$;

create or replace function trg_grade_sincroniza() returns trigger
language plpgsql security definer as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform sincronizar_diarios(old.serie_id, old.ano_letivo); end if;
  if tg_op in ('INSERT','UPDATE') then perform sincronizar_diarios(new.serie_id, new.ano_letivo); end if;
  return null;
end;
$$;
drop trigger if exists grade_sincroniza on grade_curricular;
create trigger grade_sincroniza after insert or update or delete on grade_curricular
  for each row execute function trg_grade_sincroniza();

create or replace function trg_turma_sincroniza() returns trigger
language plpgsql security definer as $$
begin
  perform sincronizar_diarios(new.serie_id, new.ano_letivo);
  return null;
end;
$$;
drop trigger if exists turma_sincroniza on turmas;
create trigger turma_sincroniza after insert or update of ativa, serie_id on turmas
  for each row execute function trg_turma_sincroniza();

-- ---------- 2. Matriz, turmas e bimestres de 2027 ----------
drop table if exists _v01_grade;
create temp table _v01_grade (serie text, materia text, pb numeric);
insert into _v01_grade values
  ('1ª série', 'Artes', 0.4),
  ('1ª série', 'Biologia', 0.4),
  ('1ª série', 'Business Lab - Projetos, Mercado e Negócios', 0.0),
  ('1ª série', 'Educação Física', 0.0),
  ('1ª série', 'Filosofia', 0.4),
  ('1ª série', 'Física', 0.4),
  ('1ª série', 'Geografia', 0.4),
  ('1ª série', 'História', 0.4),
  ('1ª série', 'Inglês', 0.4),
  ('1ª série', 'Língua Portuguesa (Escrita)', 0.4),
  ('1ª série', 'Língua Portuguesa (Leitura)', 0.4),
  ('1ª série', 'Língua Portuguesa (Língua)', 0.4),
  ('1ª série', 'Matemática - Geometria', 0.4),
  ('1ª série', 'Matemática - Álgebra', 0.4),
  ('1ª série', 'Química', 0.4),
  ('1ª série', 'Sociologia: Ética, Cidadania e Atualidades', 0.4),
  ('1º ano', 'Artes integradas', 0.0),
  ('1º ano', 'Ciências Humanas', 0.0),
  ('1º ano', 'Ciências da Natureza', 0.0),
  ('1º ano', 'Educação Física', 0.0),
  ('1º ano', 'Inglês', 0.0),
  ('1º ano', 'Língua Portuguesa', 0.0),
  ('1º ano', 'Matemática', 0.0),
  ('1º ano', 'Música', 0.0),
  ('2ª série', 'Artes', 0.4),
  ('2ª série', 'Biologia', 0.4),
  ('2ª série', 'Business Lab - Projetos, Mercado e Negócios', 0.0),
  ('2ª série', 'Educação Física', 0.0),
  ('2ª série', 'Filosofia', 0.4),
  ('2ª série', 'Física', 0.4),
  ('2ª série', 'Geografia', 0.4),
  ('2ª série', 'História', 0.4),
  ('2ª série', 'Inglês', 0.4),
  ('2ª série', 'Língua Portuguesa (Escrita)', 0.4),
  ('2ª série', 'Língua Portuguesa (Leitura)', 0.4),
  ('2ª série', 'Língua Portuguesa (Língua)', 0.4),
  ('2ª série', 'Matemática - Geometria', 0.4),
  ('2ª série', 'Matemática - Álgebra', 0.4),
  ('2ª série', 'Química', 0.4),
  ('2ª série', 'Sociologia: Ética, Cidadania e Atualidades', 0.4),
  ('2º ano', 'Artes integradas', 0.0),
  ('2º ano', 'Ciências Humanas', 0.0),
  ('2º ano', 'Ciências da Natureza', 0.0),
  ('2º ano', 'Educação Física', 0.0),
  ('2º ano', 'Inglês', 0.0),
  ('2º ano', 'Língua Portuguesa', 0.0),
  ('2º ano', 'Matemática', 0.0),
  ('2º ano', 'Música', 0.0),
  ('2º ano', 'Tecnologia e suas aplicações', 0.0),
  ('3ª série', 'Artes', 0.4),
  ('3ª série', 'Biologia', 0.4),
  ('3ª série', 'Educação Física', 0.0),
  ('3ª série', 'Filosofia', 0.4),
  ('3ª série', 'Física', 0.4),
  ('3ª série', 'Geografia', 0.4),
  ('3ª série', 'História', 0.4),
  ('3ª série', 'Inglês', 0.4),
  ('3ª série', 'Língua Portuguesa (Escrita)', 0.4),
  ('3ª série', 'Língua Portuguesa (Leitura)', 0.4),
  ('3ª série', 'Língua Portuguesa (Língua)', 0.4),
  ('3ª série', 'Matemática - Geometria', 0.4),
  ('3ª série', 'Matemática - Álgebra', 0.4),
  ('3ª série', 'Química', 0.4),
  ('3ª série', 'Sociologia: Ética, Cidadania e Atualidades', 0.4),
  ('3º ano', 'Artes integradas', 0.0),
  ('3º ano', 'Ciências Humanas', 0.0),
  ('3º ano', 'Ciências da Natureza', 0.0),
  ('3º ano', 'Educação Física', 0.0),
  ('3º ano', 'Inglês', 0.0),
  ('3º ano', 'Língua Portuguesa', 0.0),
  ('3º ano', 'Matemática', 0.0),
  ('3º ano', 'Música', 0.0),
  ('3º ano', 'Tecnologia e suas aplicações', 0.0),
  ('4º ano', 'Artes integradas', 0.0),
  ('4º ano', 'Ciências Humanas', 0.3),
  ('4º ano', 'Ciências da Natureza', 0.3),
  ('4º ano', 'Educação Física', 0.0),
  ('4º ano', 'Inglês', 0.3),
  ('4º ano', 'Língua Portuguesa', 0.3),
  ('4º ano', 'Matemática', 0.3),
  ('4º ano', 'Música', 0.0),
  ('4º ano', 'Tecnologia e suas aplicações', 0.0),
  ('5º ano', 'Artes integradas', 0.0),
  ('5º ano', 'Ciências Humanas', 0.3),
  ('5º ano', 'Ciências da Natureza', 0.3),
  ('5º ano', 'Educação Física', 0.0),
  ('5º ano', 'Inglês', 0.3),
  ('5º ano', 'Língua Portuguesa', 0.3),
  ('5º ano', 'Matemática', 0.3),
  ('5º ano', 'Música', 0.0),
  ('5º ano', 'Tecnologia e suas aplicações', 0.0),
  ('6º ano', 'Artes integradas', 0.0),
  ('6º ano', 'Ciências da Natureza', 0.35),
  ('6º ano', 'Educação Física', 0.0),
  ('6º ano', 'Geografia', 0.35),
  ('6º ano', 'História', 0.35),
  ('6º ano', 'Inglês', 0.35),
  ('6º ano', 'Língua Portuguesa (Escrita)', 0.35),
  ('6º ano', 'Língua Portuguesa - Língua e Leitura', 0.35),
  ('6º ano', 'Matemática - Geometria', 0.35),
  ('6º ano', 'Matemática - Números e Álgebra', 0.35),
  ('6º ano', 'Sociologia: Ética, Cidadania e Atualidades', 0.0),
  ('6º ano', 'Tecnologia e suas aplicações', 0.0),
  ('7º ano', 'Artes integradas', 0.0),
  ('7º ano', 'Ciências da Natureza', 0.35),
  ('7º ano', 'Educação Física', 0.0),
  ('7º ano', 'Geografia', 0.35),
  ('7º ano', 'História', 0.35),
  ('7º ano', 'Inglês', 0.35),
  ('7º ano', 'Língua Portuguesa (Escrita)', 0.35),
  ('7º ano', 'Língua Portuguesa - Língua e Leitura', 0.35),
  ('7º ano', 'Matemática - Geometria', 0.35),
  ('7º ano', 'Matemática - Números e Álgebra', 0.35),
  ('7º ano', 'Sociologia: Ética, Cidadania e Atualidades', 0.0),
  ('7º ano', 'Tecnologia e suas aplicações', 0.0),
  ('8º ano', 'Artes integradas', 0.0),
  ('8º ano', 'Ciências da Natureza', 0.35),
  ('8º ano', 'Educação Física', 0.0),
  ('8º ano', 'Geografia', 0.35),
  ('8º ano', 'História', 0.35),
  ('8º ano', 'Inglês', 0.35),
  ('8º ano', 'Língua Portuguesa (Escrita)', 0.35),
  ('8º ano', 'Língua Portuguesa - Língua e Leitura', 0.35),
  ('8º ano', 'Matemática - Geometria', 0.35),
  ('8º ano', 'Matemática - Números e Álgebra', 0.35),
  ('8º ano', 'Sociologia: Ética, Cidadania e Atualidades', 0.0),
  ('9º ano', 'Artes integradas', 0.0),
  ('9º ano', 'Ciências da Natureza', 0.35),
  ('9º ano', 'Educação Física', 0.0),
  ('9º ano', 'Geografia', 0.35),
  ('9º ano', 'História', 0.35),
  ('9º ano', 'Inglês', 0.35),
  ('9º ano', 'Língua Portuguesa (Escrita)', 0.35),
  ('9º ano', 'Língua Portuguesa - Língua e Leitura', 0.35),
  ('9º ano', 'Matemática - Geometria', 0.35),
  ('9º ano', 'Matemática - Números e Álgebra', 0.35),
  ('9º ano', 'Sociologia: Ética, Cidadania e Atualidades', 0.0);

insert into grade_curricular (serie_id, materia_id, ano_letivo, ativa)
select s.id, m.id, 2027, true
from _v01_grade v join series s on s.nome = v.serie join materias m on m.nome = v.materia
on conflict (serie_id, materia_id, ano_letivo) do update set ativa = true;

update grade_curricular set ativa = false
where ano_letivo = 2027 and (serie_id, materia_id) not in (
  select s.id, m.id from _v01_grade v join series s on s.nome = v.serie join materias m on m.nome = v.materia);

insert into turmas (serie_id, nome, ano_letivo)
select s.id, x.nome, 2027
from (values ('1º ano','T1'), ('2º ano','T1'), ('2º ano','T2'), ('3º ano','T1'), ('4º ano','T1'),
             ('5º ano','T1'), ('6º ano','T1'), ('7º ano','T1'), ('8º ano','T1'), ('9º ano','T1'),
             ('1ª série','T1'), ('2ª série','T1'), ('3ª série','T1'), ('3ª série','T2')) x(serie, nome)
join series s on s.nome = x.serie
on conflict (serie_id, nome, ano_letivo) do nothing;

insert into periodos (ano_letivo, bimestre, aberto)
select 2027, b, true from generate_series(1, 4) b
on conflict (ano_letivo, bimestre) do nothing;

-- ---------- 3. Pesos das Diretrizes 2026 (2027 e, onde a matéria coincide, 2026) ----------
update diarios d set peso_bimestral = v.pb, peso_continuas = 1 - v.pb
from turmas t, series s, materias m, _v01_grade v
where t.id = d.turma_id and s.id = t.serie_id and m.id = d.materia_id
  and v.serie = s.nome and v.materia = m.nome and d.ano_letivo in (2026, 2027);

-- Só o Administrador altera pesos (sessões sem login — SQL Editor — passam)
create or replace function trg_pesos_so_admin() returns trigger
language plpgsql security definer as $$
begin
  if (new.peso_bimestral, new.peso_continuas) is distinct from (old.peso_bimestral, old.peso_continuas)
     and coalesce(auth.jwt() ->> 'email', '') <> '' and not eh_admin() then
    raise exception 'Apenas o administrador pode alterar os pesos';
  end if;
  return new;
end;
$$;
drop trigger if exists pesos_so_admin on diarios;
create trigger pesos_so_admin before update on diarios
  for each row execute function trg_pesos_so_admin();

-- Copiar estrutura: matriz + turmas (diários e pesos vêm pelos gatilhos) + bimestres
create or replace function admin_copiar_estrutura(p_ano_origem int, p_ano_destino int)
returns jsonb language plpgsql security definer as $$
declare v_turmas int := 0; v_diarios int := 0;
begin
  if not eh_admin() then return jsonb_build_object('ok', false, 'erro', 'Apenas administradores'); end if;
  insert into grade_curricular (serie_id, materia_id, ano_letivo, ativa)
  select serie_id, materia_id, p_ano_destino, ativa from grade_curricular where ano_letivo = p_ano_origem
  on conflict do nothing;
  insert into turmas (serie_id, nome, ano_letivo)
  select serie_id, nome, p_ano_destino from turmas where ano_letivo = p_ano_origem and ativa
  on conflict do nothing;
  get diagnostics v_turmas = row_count;
  select count(*) into v_diarios from diarios where ano_letivo = p_ano_destino;
  insert into periodos (ano_letivo, bimestre, aberto)
  select p_ano_destino, b, true from generate_series(1, 4) b on conflict do nothing;
  return jsonb_build_object('ok', true, 'turmas_copiadas', v_turmas, 'diarios_copiados', v_diarios);
end;
$$;

-- ---------- 5. Bimestre fechado: só a coordenação de série corrige ----------
create or replace function periodo_aberto(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer as $$
  select coalesce((select p.aberto from periodos p join diarios d on d.ano_letivo = p.ano_letivo
                   where d.id = p_diario_id and p.bimestre = p_bimestre), true);
$$;

create or replace function eh_coord_serie_do(p_diario_id bigint)
returns boolean language sql stable security definer as $$
  select exists (select 1 from coord_series cs join diarios d on d.id = p_diario_id
                 join turmas t on t.id = d.turma_id
                 where cs.usuario_id = usuario_corrente() and cs.serie_id = t.serie_id);
$$;

create or replace function pode_editar_notas(p_diario_id bigint, p_bimestre int)
returns boolean language sql stable security definer as $$
  select case when periodo_aberto(p_diario_id, p_bimestre)
              then eh_admin() or eh_professor_do(p_diario_id) or eh_coord_do(p_diario_id)
              else eh_coord_serie_do(p_diario_id) end;
$$;

create or replace function salvar_notas(p_notas jsonb)
returns jsonb language plpgsql security definer as $$
declare
  v_nota jsonb; v_av record; v_exist record;
  v_total int := 0; v_bloq int := 0; v_conflitos jsonb := '[]'::jsonb;
begin
  for v_nota in select * from jsonb_array_elements(p_notas) loop
    select * into v_av from avaliacoes where id = (v_nota->>'avaliacao_id')::bigint;
    if not found or not pode_editar_notas(v_av.diario_id, v_av.bimestre) then
      v_bloq := v_bloq + 1; continue;
    end if;
    select * into v_exist from notas
    where avaliacao_id = v_av.id and matricula_id = (v_nota->>'matricula_id')::bigint;
    if found and v_nota->>'updated_at' is not null
       and v_exist.updated_at > (v_nota->>'updated_at')::timestamptz then
      v_conflitos := v_conflitos || jsonb_build_object('avaliacao_id', v_av.id,
        'matricula_id', v_nota->>'matricula_id', 'valor_servidor', v_exist.valor);
      continue;
    end if;
    insert into notas (avaliacao_id, matricula_id, valor, updated_at)
    values (v_av.id, (v_nota->>'matricula_id')::bigint,
            nullif(replace(coalesce(v_nota->>'valor', ''), ',', '.'), '')::numeric, now())
    on conflict (avaliacao_id, matricula_id) do update set valor = excluded.valor, updated_at = now();
    v_total := v_total + 1;
  end loop;
  return jsonb_build_object('ok', true, 'salvos', v_total, 'bloqueados', v_bloq, 'conflitos', v_conflitos);
end;
$$;

-- assinatura usada pela tela do diário
create or replace function salvar_notas(p_diario_id bigint, p_bimestre int, p_notas jsonb)
returns jsonb language sql security definer as $$ select salvar_notas(p_notas); $$;

create or replace function salvar_avaliacao(p_avaliacao jsonb)
returns jsonb language plpgsql security definer as $$
declare v_id bigint; v_diario bigint; v_bim int;
begin
  if p_avaliacao->>'id' is not null then
    select diario_id, bimestre into v_diario, v_bim from avaliacoes where id = (p_avaliacao->>'id')::bigint;
  else
    v_diario := (p_avaliacao->>'diario_id')::bigint; v_bim := (p_avaliacao->>'bimestre')::int;
  end if;
  if v_diario is null or not pode_editar_notas(v_diario, v_bim) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão (ou bimestre fechado)');
  end if;
  if p_avaliacao->>'id' is not null then
    update avaliacoes set nome = p_avaliacao->>'nome', data = (p_avaliacao->>'data')::date,
      peso = coalesce((p_avaliacao->>'peso')::int, peso), ordem = coalesce((p_avaliacao->>'ordem')::int, ordem)
    where id = (p_avaliacao->>'id')::bigint returning id into v_id;
  else
    insert into avaliacoes (diario_id, bimestre, pacote_id, nome, data, peso, ordem)
    values (v_diario, v_bim, (p_avaliacao->>'pacote_id')::bigint, p_avaliacao->>'nome',
            (p_avaliacao->>'data')::date, coalesce((p_avaliacao->>'peso')::int, 1),
            coalesce((p_avaliacao->>'ordem')::int, 0))
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function salvar_pacotes(p_pacotes jsonb)
returns jsonb language plpgsql security definer as $$
declare v_pac jsonb; v_diario bigint; v_bim int;
begin
  for v_pac in select * from jsonb_array_elements(p_pacotes) loop
    if v_pac->>'id' is not null then
      select diario_id, bimestre into v_diario, v_bim from pacotes where id = (v_pac->>'id')::bigint;
    else
      v_diario := (v_pac->>'diario_id')::bigint; v_bim := (v_pac->>'bimestre')::int;
    end if;
    if v_diario is null or not pode_editar_notas(v_diario, v_bim) then continue; end if;
    if v_pac->>'id' is not null then
      update pacotes set descricao = v_pac->>'descricao', percentual = (v_pac->>'percentual')::numeric
      where id = (v_pac->>'id')::bigint;
    else
      insert into pacotes (diario_id, bimestre, bloco, codigo, descricao, percentual)
      values (v_diario, v_bim, (v_pac->>'bloco')::bloco_tipo, v_pac->>'codigo',
              v_pac->>'descricao', (v_pac->>'percentual')::numeric);
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function salvar_ajuste(p_ajuste jsonb)
returns jsonb language plpgsql security definer as $$
declare
  v_tipo ajuste_tipo := (p_ajuste->>'tipo')::ajuste_tipo;
  v_diario bigint := (p_ajuste->>'diario_id')::bigint;
  v_bim int := (p_ajuste->>'bimestre')::int;
  v_valor numeric := (p_ajuste->>'valor')::numeric;
  v_fechado boolean := not periodo_aberto(v_diario, v_bim);
  v_id bigint;
begin
  if v_fechado then
    if not eh_coord_serie_do(v_diario) then
      return jsonb_build_object('ok', false, 'erro', 'Bimestre fechado: apenas a coordenação de série pode corrigir');
    end if;
  elsif v_tipo = 'acrescimo' then
    if not (eh_admin() or eh_professor_do(v_diario) or eh_coord_do(v_diario)) then
      return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
    end if;
  elsif not (eh_admin() or eh_coord_do(v_diario)) then
    return jsonb_build_object('ok', false, 'erro', 'Apenas coordenação/admin');
  end if;

  if v_tipo = 'acrescimo' and v_valor not between 0.1 and 0.9 then
    return jsonb_build_object('ok', false, 'erro', 'Acréscimo deve ser entre 0,1 e 0,9');
  end if;
  if v_tipo = 'bonus' then
    if v_valor not between 0 and 10 then
      return jsonb_build_object('ok', false, 'erro', 'Bônus máximo é 10 pontos');
    end if;
    if coalesce(p_ajuste->>'justificativa', '') = '' then
      return jsonb_build_object('ok', false, 'erro', 'Bônus exige justificativa');
    end if;
  end if;

  insert into ajustes (matricula_id, diario_id, bimestre, tipo, valor, justificativa, autor_id)
  values ((p_ajuste->>'matricula_id')::bigint, v_diario, v_bim, v_tipo, v_valor,
          p_ajuste->>'justificativa', usuario_corrente())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function carregar_diario(p_diario_id bigint, p_bimestre int default null)
returns jsonb
language plpgsql
security definer
as $$
begin
  if not pode_ver(p_diario_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão');
  end if;

  return jsonb_build_object(
    'ok', true,
    'periodos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'bimestre', b,
        'aberto', periodo_aberto(p_diario_id, b),
        'pode_editar', pode_editar_notas(p_diario_id, b)
      ) order by b), '[]'::jsonb)
      from generate_series(1, 4) b
    ),
    'diario', (
      select jsonb_build_object(
        'id', d.id, 'turma', t.nome, 'serie', s.nome,
        'materia', m.nome, 'area', a.nome,
        'peso_bimestral', d.peso_bimestral,
        'peso_continuas', d.peso_continuas
      )
      from diarios d
      join turmas t on t.id = d.turma_id
      join series s on s.id = t.serie_id
      join materias m on m.id = d.materia_id
      join areas a on a.id = m.area_id
      where d.id = p_diario_id
    ),
    'alunos', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', mat.id,
          'aluno_id', al.id,
          'numero', mat.numero,
          'nome', al.nome,
          'ra', al.ra,
          'situacao', mat.situacao
        )
        order by mat.numero, al.nome
      ), '[]'::jsonb)
      from matriculas mat
      join alunos al on al.id = mat.aluno_id
      join diarios d on d.turma_id = mat.turma_id and d.ano_letivo = mat.ano_letivo
      where d.id = p_diario_id
    ),
    'pacotes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'bimestre', p.bimestre, 'bloco', p.bloco,
          'codigo', p.codigo, 'descricao', p.descricao,
          'percentual', p.percentual
        )
        order by p.bimestre, p.bloco, p.codigo
      ), '[]'::jsonb)
      from pacotes p
      where p.diario_id = p_diario_id
        and (p_bimestre is null or p.bimestre = p_bimestre)
    ),
    'avaliacoes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', av.id, 'bimestre', av.bimestre,
          'pacote_id', av.pacote_id, 'nome', av.nome,
          'data', av.data, 'peso', av.peso, 'ordem', av.ordem
        )
        order by av.bimestre, av.ordem
      ), '[]'::jsonb)
      from avaliacoes av
      where av.diario_id = p_diario_id
        and (p_bimestre is null or av.bimestre = p_bimestre)
    ),
    'notas', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', n.id, 'avaliacao_id', n.avaliacao_id,
          'matricula_id', n.matricula_id, 'valor', n.valor,
          'updated_at', n.updated_at
        )
      ), '[]'::jsonb)
      from notas n
      join avaliacoes av on av.id = n.avaliacao_id
      where av.diario_id = p_diario_id
        and (p_bimestre is null or av.bimestre = p_bimestre)
    ),
    'ajustes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', aj.id, 'matricula_id', aj.matricula_id,
          'bimestre', aj.bimestre, 'tipo', aj.tipo,
          'valor', aj.valor, 'justificativa', aj.justificativa,
          'autor_id', aj.autor_id, 'created_at', aj.created_at
        )
        order by aj.bimestre, aj.tipo
      ), '[]'::jsonb)
      from ajustes aj
      where aj.diario_id = p_diario_id
        and (p_bimestre is null or aj.bimestre = p_bimestre)
    ),
    'medias', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'matricula_id', cm.matricula_id,
          'bimestre', cm.bimestre,
          'media_bimestral', cm.media_bimestral,
          'media_continuas', cm.media_continuas,
          'media_base', cm.media_base,
          'recuperacao', cm.recuperacao,
          'conselho', cm.conselho,
          'acrescimo', cm.acrescimo,
          'bonus', cm.bonus,
          'resultado', cm.resultado
        )
      ), '[]'::jsonb)
      from calc_medias(p_diario_id) cm
      where p_bimestre is null or cm.bimestre = p_bimestre
    )
  );
end;
$$;

-- ---------- 6. Atribuições: Administrador + Secretaria ----------
drop policy if exists "atribuicoes_admin" on atribuicoes;
drop policy if exists "atribuicoes_manage" on atribuicoes;
create policy "atribuicoes_manage" on atribuicoes for all to authenticated
  using (eh_admin() or eh_secretaria()) with check (eh_admin() or eh_secretaria());

-- ---------- 7. Funções da Secretaria ----------
create or replace function _pode_secretaria() returns boolean
language sql stable security definer as $$ select eh_admin() or eh_secretaria(); $$;

create or replace function _matricula_tem_historico(p_matricula_id bigint) returns boolean
language sql stable security definer as $$
  select exists (select 1 from notas where matricula_id = p_matricula_id)
      or exists (select 1 from ajustes where matricula_id = p_matricula_id)
      or exists (select 1 from frequencia where matricula_id = p_matricula_id)
      or exists (select 1 from ocorrencias_aula where matricula_id = p_matricula_id);
$$;

create or replace function _proximo_numero(p_turma_id bigint) returns int
language sql stable security definer as $$
  select coalesce(max(numero), 0) + 1 from matriculas where turma_id = p_turma_id;
$$;

create or replace function renumerar_turma(p_turma_id bigint)
returns jsonb language plpgsql security definer as $$
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  update matriculas m set numero = x.n from (
    select mat.id, row_number() over (order by (mat.situacao <> 'ativo'), unaccent_nome(al.nome)) as n
    from matriculas mat join alunos al on al.id = mat.aluno_id where mat.turma_id = p_turma_id
  ) x where x.id = m.id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function unaccent_nome(t text) returns text language sql immutable as $$
  select translate(upper(t), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN');
$$;

create or replace function incluir_aluno(p_nome text, p_ra text, p_turma_id bigint,
  p_cpf text default null, p_nascimento date default null)
returns jsonb language plpgsql security definer as $$
declare v_turma record; v_aluno_id bigint; v_mat_id bigint;
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  if coalesce(trim(p_nome), '') = '' then return jsonb_build_object('ok', false, 'erro', 'Nome é obrigatório'); end if;
  select * into v_turma from turmas where id = p_turma_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Turma não encontrada'); end if;

  if coalesce(trim(p_ra), '') <> '' then select id into v_aluno_id from alunos where ra = trim(p_ra); end if;
  if v_aluno_id is null then
    insert into alunos (nome, ra, cpf, nascimento)
    values (upper(trim(p_nome)), nullif(trim(p_ra), ''), nullif(trim(p_cpf), ''), p_nascimento)
    returning id into v_aluno_id;
  end if;
  if exists (select 1 from matriculas where aluno_id = v_aluno_id and ano_letivo = v_turma.ano_letivo and situacao = 'ativo') then
    return jsonb_build_object('ok', false, 'erro', 'Aluno já está matriculado neste ano — use "mover de turma"');
  end if;
  insert into matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
  values (v_aluno_id, p_turma_id, v_turma.ano_letivo, _proximo_numero(p_turma_id), 'ativo')
  on conflict (aluno_id, turma_id, ano_letivo) do update set situacao = 'ativo', data_situacao = null
  returning id into v_mat_id;
  return jsonb_build_object('ok', true, 'aluno_id', v_aluno_id, 'matricula_id', v_mat_id);
end;
$$;

create or replace function mover_aluno(p_matricula_id bigint, p_turma_id bigint)
returns jsonb language plpgsql security definer as $$
declare v_mat record; v_dest record; v_novo bigint;
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  select * into v_mat from matriculas where id = p_matricula_id;
  select * into v_dest from turmas where id = p_turma_id;
  if v_mat.id is null or v_dest.id is null then return jsonb_build_object('ok', false, 'erro', 'Matrícula ou turma não encontrada'); end if;
  if v_dest.ano_letivo <> v_mat.ano_letivo then return jsonb_build_object('ok', false, 'erro', 'A turma de destino é de outro ano letivo'); end if;
  if v_mat.turma_id = p_turma_id then return jsonb_build_object('ok', true); end if;

  if _matricula_tem_historico(p_matricula_id) then
    -- já tem notas/frequência: guarda a matrícula antiga como transferida
    update matriculas set situacao = 'transferido', data_situacao = current_date where id = p_matricula_id;
    insert into matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
    values (v_mat.aluno_id, p_turma_id, v_mat.ano_letivo, _proximo_numero(p_turma_id), 'ativo')
    on conflict (aluno_id, turma_id, ano_letivo) do update set situacao = 'ativo', data_situacao = null
    returning id into v_novo;
    return jsonb_build_object('ok', true, 'matricula_id', v_novo, 'historico_mantido', true);
  end if;
  update matriculas set turma_id = p_turma_id, numero = _proximo_numero(p_turma_id) where id = p_matricula_id;
  return jsonb_build_object('ok', true, 'matricula_id', p_matricula_id, 'historico_mantido', false);
end;
$$;

create or replace function excluir_aluno(p_aluno_id bigint)
returns jsonb language plpgsql security definer as $$
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  if exists (select 1 from matriculas m where m.aluno_id = p_aluno_id and _matricula_tem_historico(m.id)) then
    return jsonb_build_object('ok', false, 'erro',
      'O aluno já tem notas ou frequência. Marque a matrícula como transferido ou desistente em vez de excluir.');
  end if;
  delete from autorizados_retirada where aluno_id = p_aluno_id;
  delete from contatos_emergencia where aluno_id = p_aluno_id;
  delete from responsaveis where aluno_id = p_aluno_id;
  delete from historico_escolar where aluno_id = p_aluno_id;
  delete from alunos_dados where aluno_id = p_aluno_id;
  delete from sessoes_aluno where aluno_id = p_aluno_id;
  delete from matriculas where aluno_id = p_aluno_id;
  delete from alunos where id = p_aluno_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function situacao_matricula_set(p_matricula_id bigint, p_situacao situacao_matricula)
returns jsonb language plpgsql security definer as $$
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  update matriculas set situacao = p_situacao,
    data_situacao = case when p_situacao = 'ativo' then null else current_date end
  where id = p_matricula_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Fecha a turma; com destino, junta os alunos ativos na turma de destino
create or replace function fechar_turma(p_turma_id bigint, p_destino_id bigint default null)
returns jsonb language plpgsql security definer as $$
declare r record; v_n int := 0;
begin
  if not _pode_secretaria() then return jsonb_build_object('ok', false, 'erro', 'Sem permissão'); end if;
  if p_destino_id is not null then
    if p_destino_id = p_turma_id then return jsonb_build_object('ok', false, 'erro', 'Escolha outra turma de destino'); end if;
    for r in select id from matriculas where turma_id = p_turma_id and situacao = 'ativo' loop
      perform mover_aluno(r.id, p_destino_id); v_n := v_n + 1;
    end loop;
  elsif exists (select 1 from matriculas where turma_id = p_turma_id and situacao = 'ativo') then
    return jsonb_build_object('ok', false, 'erro', 'A turma ainda tem alunos ativos: escolha a turma de destino ou mova os alunos antes');
  end if;
  update turmas set ativa = false where id = p_turma_id;
  return jsonb_build_object('ok', true, 'movidos', v_n);
end;
$$;

grant execute on function renumerar_turma(bigint), incluir_aluno(text, text, bigint, text, date),
  mover_aluno(bigint, bigint), excluir_aluno(bigint), situacao_matricula_set(bigint, situacao_matricula),
  fechar_turma(bigint, bigint), salvar_notas(bigint, int, jsonb), periodo_aberto(bigint, int),
  pode_editar_notas(bigint, int) to authenticated;
grant insert, update, delete on turmas, grade_curricular, materias, alunos, matriculas to authenticated;
grant insert, update on diarios to authenticated;

drop table if exists _v01_materias;
drop table if exists _v01_grade;
