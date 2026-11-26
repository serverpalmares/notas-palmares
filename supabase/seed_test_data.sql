-- ============================================================
-- Seed Test Data — Dados de teste para validação do Notas Palmares v0.2
-- ============================================================

-- ============================================================
-- 1. Atualizar função painel() com notas_lancadas e alertas
-- ============================================================

CREATE OR REPLACE FUNCTION painel(p_ano_letivo int DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_ano int;
BEGIN
  v_ano := coalesce(p_ano_letivo, extract(year from current_date)::int);

  RETURN jsonb_build_object(
    'ok', true,
    'series', (
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'id', s.id, 'nome', s.nome, 'segmento', s.segmento,
          'turmas', (
            SELECT coalesce(jsonb_agg(
              jsonb_build_object(
                'id', t.id, 'nome', t.nome,
                'alunos_ativos', (
                  SELECT count(*) FROM matriculas m
                  WHERE m.turma_id = t.id AND m.ano_letivo = v_ano AND m.situacao = 'ativo'
                ),
                'diarios', (
                  SELECT count(*) FROM diarios d WHERE d.turma_id = t.id AND d.ano_letivo = v_ano
                )
              )
            ), '[]'::jsonb)
            FROM turmas t WHERE t.serie_id = s.id AND t.ano_letivo = v_ano AND t.ativa
          )
        )
        ORDER BY s.ordem
      ), '[]'::jsonb)
      FROM series s
    ),
    'periodos', (
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'bimestre', p.bimestre, 'inicio', p.inicio,
          'fim', p.fim, 'aberto', p.aberto
        ) ORDER BY p.bimestre
      ), '[]'::jsonb)
      FROM periodos p WHERE p.ano_letivo = v_ano
    ),
    'totais', jsonb_build_object(
      'alunos_ativos', (
        SELECT count(DISTINCT m.aluno_id) FROM matriculas m
        WHERE m.ano_letivo = v_ano AND m.situacao = 'ativo'
      ),
      'professores', (
        SELECT count(*) FROM usuarios WHERE perfil = 'professor' AND ativo
      ),
      'diarios', (
        SELECT count(*) FROM diarios WHERE ano_letivo = v_ano
      ),
      'notas_lancadas', (
        SELECT count(*) FROM notas n
        JOIN avaliacoes av ON av.id = n.avaliacao_id
        JOIN diarios d ON d.id = av.diario_id
        WHERE d.ano_letivo = v_ano AND n.valor IS NOT NULL
      ),
      'alertas', (
        SELECT count(*) FROM alertas_coordenacao ac
        JOIN diarios d ON d.id = ac.diario_id
        WHERE d.ano_letivo = v_ano AND ac.resolvido = false
      )
    )
  );
END;
$$;

-- ============================================================
-- 2. Abrir o 1º bimestre
-- ============================================================

UPDATE periodos SET aberto = true WHERE bimestre = 1 AND ano_letivo = 2026;

-- ============================================================
-- 3. Inserir professor de teste
-- ============================================================

INSERT INTO usuarios (email, nome, perfil, ativo) VALUES
  ('professor.teste@colegiopalmares.com.br', 'Ana Maria Silva (Prof.)', 'professor', true),
  ('coord.fund1@colegiopalmares.com.br', 'Carlos Oliveira (Coord.)', 'coordenador_serie', true)
ON CONFLICT (email) DO NOTHING;

-- ============================================================
-- 4. Inserir alunos de teste (5 por turma, primeiras 4 turmas)
-- ============================================================

-- Alunos do 1º ano T1
INSERT INTO alunos (nome, ra, cpf, nascimento) VALUES
  ('Alice Martins', 'RA2026001', '11111111101', '2019-03-15'),
  ('Bruno Costa', 'RA2026002', '11111111102', '2019-05-22'),
  ('Camila Rodrigues', 'RA2026003', '11111111103', '2019-01-10'),
  ('Daniel Ferreira', 'RA2026004', '11111111104', '2019-07-08'),
  ('Elena Sousa', 'RA2026005', '11111111105', '2019-11-30');

-- Alunos do 1º ano T2
INSERT INTO alunos (nome, ra, cpf, nascimento) VALUES
  ('Felipe Andrade', 'RA2026006', '11111111106', '2019-02-14'),
  ('Gabriela Lima', 'RA2026007', '11111111107', '2019-04-28'),
  ('Henrique Alves', 'RA2026008', '11111111108', '2019-06-17'),
  ('Isabela Santos', 'RA2026009', '11111111109', '2019-08-23'),
  ('João Pedro Melo', 'RA2026010', '11111111110', '2019-12-05');

-- Alunos do 6º ano T1
INSERT INTO alunos (nome, ra, cpf, nascimento) VALUES
  ('Karen Oliveira', 'RA2026011', '22222222201', '2014-01-20'),
  ('Lucas Pereira', 'RA2026012', '22222222202', '2014-03-12'),
  ('Marina Ribeiro', 'RA2026013', '22222222203', '2014-07-04'),
  ('Nicolas Gomes', 'RA2026014', '22222222204', '2014-09-18'),
  ('Olivia Duarte', 'RA2026015', '22222222205', '2014-11-25');

-- Alunos da 1ª série EM T1
INSERT INTO alunos (nome, ra, cpf, nascimento) VALUES
  ('Paulo Henrique', 'RA2026016', '33333333301', '2010-02-10'),
  ('Rafaela Campos', 'RA2026017', '33333333302', '2010-04-22'),
  ('Samuel Araújo', 'RA2026018', '33333333303', '2010-08-15'),
  ('Tatiana Nunes', 'RA2026019', '33333333304', '2010-10-30'),
  ('Vinícius Barros', 'RA2026020', '33333333305', '2010-12-18');

-- ============================================================
-- 5. Matrículas
-- ============================================================

-- 1º ano T1 (turma_id via subquery)
INSERT INTO matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
SELECT a.id, t.id, 2026, row_number() OVER (ORDER BY a.nome), 'ativo'
FROM alunos a
CROSS JOIN (
  SELECT t.id FROM turmas t
  JOIN series s ON s.id = t.serie_id
  WHERE s.nome = '1º ano' AND t.nome = 'T1' AND t.ano_letivo = 2026
) t
WHERE a.ra IN ('RA2026001','RA2026002','RA2026003','RA2026004','RA2026005');

-- 1º ano T2
INSERT INTO matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
SELECT a.id, t.id, 2026, row_number() OVER (ORDER BY a.nome), 'ativo'
FROM alunos a
CROSS JOIN (
  SELECT t.id FROM turmas t
  JOIN series s ON s.id = t.serie_id
  WHERE s.nome = '1º ano' AND t.nome = 'T2' AND t.ano_letivo = 2026
) t
WHERE a.ra IN ('RA2026006','RA2026007','RA2026008','RA2026009','RA2026010');

-- 6º ano T1
INSERT INTO matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
SELECT a.id, t.id, 2026, row_number() OVER (ORDER BY a.nome), 'ativo'
FROM alunos a
CROSS JOIN (
  SELECT t.id FROM turmas t
  JOIN series s ON s.id = t.serie_id
  WHERE s.nome = '6º ano' AND t.nome = 'T1' AND t.ano_letivo = 2026
) t
WHERE a.ra IN ('RA2026011','RA2026012','RA2026013','RA2026014','RA2026015');

-- 1ª série EM T1
INSERT INTO matriculas (aluno_id, turma_id, ano_letivo, numero, situacao)
SELECT a.id, t.id, 2026, row_number() OVER (ORDER BY a.nome), 'ativo'
FROM alunos a
CROSS JOIN (
  SELECT t.id FROM turmas t
  JOIN series s ON s.id = t.serie_id
  WHERE s.nome = '1ª série' AND t.nome = 'T1' AND t.ano_letivo = 2026
) t
WHERE a.ra IN ('RA2026016','RA2026017','RA2026018','RA2026019','RA2026020');

-- ============================================================
-- 6. Atribuir professor aos diários do 6º ano T1
-- ============================================================

INSERT INTO atribuicoes (usuario_id, diario_id)
SELECT u.id, d.id
FROM usuarios u
CROSS JOIN diarios d
JOIN turmas t ON t.id = d.turma_id
JOIN series s ON s.id = t.serie_id
WHERE u.email = 'professor.teste@colegiopalmares.com.br'
  AND s.nome = '6º ano' AND t.nome = 'T1' AND d.ano_letivo = 2026;

-- Atribuir coordenador de série ao Fund I
INSERT INTO coord_series (usuario_id, serie_id)
SELECT u.id, s.id
FROM usuarios u
CROSS JOIN series s
WHERE u.email = 'coord.fund1@colegiopalmares.com.br'
  AND s.segmento = 'fund1';

-- ============================================================
-- 7. Verificação final
-- ============================================================

SELECT 'alunos' as tabela, count(*) as total FROM alunos
UNION ALL SELECT 'matriculas', count(*) FROM matriculas
UNION ALL SELECT 'usuarios', count(*) FROM usuarios
UNION ALL SELECT 'atribuicoes', count(*) FROM atribuicoes
UNION ALL SELECT 'coord_series', count(*) FROM coord_series;
