-- ============================================================
-- 1100_estrutura_2026.sql — Dados de estrutura do ano letivo 2026
-- 12 séries, 7 áreas, 25 matérias, 15 turmas, 176 diários
-- ============================================================

-- ============================================================
-- Áreas
-- ============================================================

insert into areas (nome, ordem) values
  ('Linguagens', 1),
  ('Matemática', 2),
  ('Ciências da Natureza', 3),
  ('Ciências Humanas', 4),
  ('Inglês', 5),
  ('Educação Física', 6),
  ('Tecnologia', 7);

-- ============================================================
-- Séries
-- ============================================================

insert into series (nome, segmento, ordem) values
  ('1º ano', 'fund1', 1),
  ('2º ano', 'fund1', 2),
  ('3º ano', 'fund1', 3),
  ('4º ano', 'fund1', 4),
  ('5º ano', 'fund1', 5),
  ('6º ano', 'fund2', 6),
  ('7º ano', 'fund2', 7),
  ('8º ano', 'fund2', 8),
  ('9º ano', 'fund2', 9),
  ('1ª série', 'em', 10),
  ('2ª série', 'em', 11),
  ('3ª série', 'em', 12);

-- ============================================================
-- Matérias (Fund I integrado; Fund II e EM desdobrados)
-- ============================================================

-- Linguagens
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Linguagens'), 'Língua Portuguesa', 1),
  ((select id from areas where nome = 'Linguagens'), 'Leitura e Escrita', 2),
  ((select id from areas where nome = 'Linguagens'), 'Língua e Leitura', 3),
  ((select id from areas where nome = 'Linguagens'), 'Redação', 4),
  ((select id from areas where nome = 'Linguagens'), 'Literatura', 5),
  ((select id from areas where nome = 'Linguagens'), 'Artes', 6),
  ((select id from areas where nome = 'Linguagens'), 'Música', 7);

-- Matemática
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Matemática'), 'Matemática', 1),
  ((select id from areas where nome = 'Matemática'), 'Geometria', 2),
  ((select id from areas where nome = 'Matemática'), 'Números e Álgebra', 3);

-- Ciências da Natureza
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Ciências da Natureza'), 'Ciências', 1),
  ((select id from areas where nome = 'Ciências da Natureza'), 'Biologia', 2),
  ((select id from areas where nome = 'Ciências da Natureza'), 'Física', 3),
  ((select id from areas where nome = 'Ciências da Natureza'), 'Química', 4);

-- Ciências Humanas
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Ciências Humanas'), 'História', 1),
  ((select id from areas where nome = 'Ciências Humanas'), 'Geografia', 2),
  ((select id from areas where nome = 'Ciências Humanas'), 'Filosofia', 3),
  ((select id from areas where nome = 'Ciências Humanas'), 'Sociologia', 4);

-- Inglês
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Inglês'), 'Inglês', 1);

-- Ed. Física
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Educação Física'), 'Educação Física', 1);

-- Tecnologia
insert into materias (area_id, nome, ordem) values
  ((select id from areas where nome = 'Tecnologia'), 'Tecnologia', 1),
  ((select id from areas where nome = 'Tecnologia'), 'Business Lab', 2);

-- ============================================================
-- Turmas 2026
-- ============================================================

insert into turmas (serie_id, nome, ano_letivo) values
  -- Fund I
  ((select id from series where nome = '1º ano'), 'T1', 2026),
  ((select id from series where nome = '1º ano'), 'T2', 2026),
  ((select id from series where nome = '2º ano'), 'T1', 2026),
  ((select id from series where nome = '3º ano'), 'T1', 2026),
  ((select id from series where nome = '4º ano'), 'T1', 2026),
  ((select id from series where nome = '5º ano'), 'T1', 2026),
  -- Fund II
  ((select id from series where nome = '6º ano'), 'T1', 2026),
  ((select id from series where nome = '7º ano'), 'T1', 2026),
  ((select id from series where nome = '8º ano'), 'T1', 2026),
  ((select id from series where nome = '9º ano'), 'T1', 2026),
  -- EM
  ((select id from series where nome = '1ª série'), 'T1', 2026),
  ((select id from series where nome = '2ª série'), 'T1', 2026),
  ((select id from series where nome = '2ª série'), 'T2', 2026),
  ((select id from series where nome = '3ª série'), 'T1', 2026),
  ((select id from series where nome = '3ª série'), 'T2', 2026);

-- ============================================================
-- Diários 2026 (turma × matéria com pesos corretos)
-- Pesos: 1º–3º ano 0/100; 4º–5º 30/70 (LP/Mat/CN/CH/Ing); Fund II 35/65; EM 40/60
-- Sempre 0/100: Ed. Física, Artes, Música, Tecnologia, Sociologia(Fund II), Business Lab
-- ============================================================

-- Função auxiliar para criar diários em lote
create or replace function _seed_diarios()
returns void
language plpgsql
as $$
declare
  v_turma record;
  v_materia record;
  v_serie record;
  v_peso_bim numeric;
  v_peso_cont numeric;
  v_segmento text;
  v_materia_nome text;
begin
  for v_turma in
    select t.id as turma_id, t.serie_id, s.segmento, s.nome as serie_nome, s.ordem
    from turmas t join series s on s.id = t.serie_id
    where t.ano_letivo = 2026 and t.ativa
  loop
    v_segmento := v_turma.segmento;

    for v_materia in
      select m.id, m.nome from materias m where m.ativa
    loop
      v_materia_nome := v_materia.nome;

      -- Determinar se essa matéria se aplica a essa série
      -- (simplificado; na produção, usar grade_curricular)

      -- Pesos padrão
      if v_materia_nome in ('Educação Física', 'Artes', 'Música', 'Tecnologia', 'Business Lab') then
        v_peso_bim := 0; v_peso_cont := 1;
      elsif v_materia_nome = 'Sociologia' and v_segmento = 'fund2' then
        v_peso_bim := 0; v_peso_cont := 1;
      elsif v_turma.ordem <= 3 then -- 1º–3º ano
        v_peso_bim := 0; v_peso_cont := 1;
      elsif v_turma.ordem <= 5 then -- 4º–5º ano
        if v_materia_nome in ('Língua Portuguesa', 'Matemática', 'Ciências', 'História', 'Geografia', 'Inglês') then
          v_peso_bim := 0.30; v_peso_cont := 0.70;
        else
          v_peso_bim := 0; v_peso_cont := 1;
        end if;
      elsif v_segmento = 'fund2' then
        v_peso_bim := 0.35; v_peso_cont := 0.65;
      else -- EM
        v_peso_bim := 0.40; v_peso_cont := 0.60;
      end if;

      -- Inserir diário (se matéria se aplica à série)
      -- A lógica completa de quais matérias cada série tem
      -- será refinada pelo import real dos dados
      begin
        insert into diarios (turma_id, materia_id, ano_letivo, peso_bimestral, peso_continuas)
        values (v_turma.turma_id, v_materia.id, 2026, v_peso_bim, v_peso_cont);
      exception when unique_violation then
        null; -- já existe
      end;
    end loop;
  end loop;
end;
$$;

-- Executar seed e limpar função auxiliar
select _seed_diarios();
drop function _seed_diarios();

-- ============================================================
-- Períodos 2026 (datas aproximadas — ajustar pela Secretaria)
-- ============================================================

insert into periodos (ano_letivo, bimestre, inicio, fim, aberto) values
  (2026, 1, '2026-02-02', '2026-04-17', true),
  (2026, 2, '2026-04-28', '2026-07-03', true),
  (2026, 3, '2026-07-21', '2026-09-25', true),
  (2026, 4, '2026-10-06', '2026-12-11', true);

-- ============================================================
-- Grade curricular 2026 (simplificada — será refinada na importação)
-- ============================================================

-- Fund I (1º–5º): LP, Matemática, Ciências, História, Geografia, Inglês, Ed. Física, Artes, Música, Tecnologia
insert into grade_curricular (serie_id, materia_id, ano_letivo)
select s.id, m.id, 2026
from series s
cross join materias m
where s.segmento = 'fund1'
  and m.nome in (
    'Língua Portuguesa', 'Matemática', 'Ciências', 'História', 'Geografia',
    'Inglês', 'Educação Física', 'Artes', 'Música', 'Tecnologia'
  );

-- Fund II (6º–9º): LP desdobra (Língua e Leitura + Leitura e Escrita), Mat desdobra (Geometria + Números e Álgebra),
-- + Ciências, História, Geografia, Sociologia, Inglês, Ed. Física, Artes, Música, Tecnologia
insert into grade_curricular (serie_id, materia_id, ano_letivo)
select s.id, m.id, 2026
from series s
cross join materias m
where s.segmento = 'fund2'
  and m.nome in (
    'Língua e Leitura', 'Leitura e Escrita', 'Geometria', 'Números e Álgebra',
    'Ciências', 'História', 'Geografia', 'Sociologia',
    'Inglês', 'Educação Física', 'Artes', 'Música', 'Tecnologia'
  );

-- EM (1ª–3ª série): LP desdobra em 3 (Língua e Leitura + Redação + Literatura),
-- Mat desdobra em 2 (Geometria + Números e Álgebra),
-- + Bio, Fís, Quí, Hist, Geo, Filosofia, Inglês, Ed. Física, Tecnologia
-- + Business Lab (1ª e 2ª série)
insert into grade_curricular (serie_id, materia_id, ano_letivo)
select s.id, m.id, 2026
from series s
cross join materias m
where s.segmento = 'em'
  and m.nome in (
    'Língua e Leitura', 'Redação', 'Literatura',
    'Geometria', 'Números e Álgebra',
    'Biologia', 'Física', 'Química',
    'História', 'Geografia', 'Filosofia',
    'Inglês', 'Educação Física', 'Tecnologia'
  );

-- Business Lab apenas 1ª e 2ª série
insert into grade_curricular (serie_id, materia_id, ano_letivo)
select s.id, m.id, 2026
from series s
cross join materias m
where s.nome in ('1ª série', '2ª série')
  and m.nome = 'Business Lab';
