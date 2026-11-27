import { useState } from 'react';
import { rpc, tabela } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { media, corMedia } from '../util';

// ============================================================
// Mapa da Turma — visão cruzada matéria × aluno
// ============================================================

export default function MapaTurma() {
  const anoAtual = new Date().getFullYear();
  const [turmaId, setTurmaId] = useState(null);
  const [bimestre, setBimestre] = useState(1);

  // Listar turmas
  const { dados: turmas, carregando: carregandoTurmas } = useDados(
    () => tabela('turmas', (q) => q.select('id, nome, series(nome, ordem)').eq('ano_letivo', anoAtual).order('nome')),
    [anoAtual]
  );

  // Mapa da turma selecionada
  const { dados: mapa, carregando: carregandoMapa, erro } = useDados(
    () => turmaId ? rpc('mapa_turma', { p_turma_id: turmaId, p_bimestre: bimestre }) : Promise.resolve(null),
    [turmaId, bimestre]
  );

  if (carregandoTurmas) return <Carregando msg="Carregando turmas..." />;

  const turmasOrdenadas = (turmas || []).sort((a, b) => {
    const oa = a.series?.ordem ?? 999;
    const ob = b.series?.ordem ?? 999;
    return oa - ob || a.nome.localeCompare(b.nome);
  });

  return (
    <div>
      <h2 style={{ marginBottom: '1rem' }}>Mapa da Turma</h2>

      {/* Filtros */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={turmaId || ''}
          onChange={(e) => setTurmaId(e.target.value ? Number(e.target.value) : null)}
          style={{ padding: '0.4rem 0.75rem' }}
        >
          <option value="">Selecione uma turma</option>
          {turmasOrdenadas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.series?.nome} — {t.nome}
            </option>
          ))}
        </select>

        <div className="bimestre-tabs">
          {[1, 2, 3, 4].map((b) => (
            <button key={b} className={bimestre === b ? 'ativo' : ''} onClick={() => setBimestre(b)}>
              {b}º Bim
            </button>
          ))}
        </div>
      </div>

      {!turmaId && <div className="vazio">Selecione uma turma para ver o mapa.</div>}
      {turmaId && carregandoMapa && <Carregando msg="Carregando mapa..." />}
      {turmaId && erro && <Erro msg={erro} />}
      {turmaId && mapa && <TabelaMapa mapa={mapa} />}
    </div>
  );
}

function TabelaMapa({ mapa }) {
  // v0.2 mapa_turma returns: {ok, turma, alunos: [{nome, numero, matricula_id, materias: [{materia, diario_id, medias, media_anual}]}]}
  const alunos = mapa.alunos || [];

  if (!alunos.length) return <div className="vazio">Nenhum aluno encontrado.</div>;

  // Extract unique materia list from first aluno (all alunos share the same set)
  const materias = alunos[0]?.materias || [];
  if (!materias.length) return <div className="vazio">Nenhuma matéria encontrada.</div>;

  return (
    <div className="grade-wrap">
      <table className="grade">
        <thead>
          <tr>
            <th className="col-aluno">Aluno</th>
            {materias.map((m) => (
              <th key={m.diario_id} style={{ fontSize: '0.7rem', maxWidth: '80px', textAlign: 'center' }}>
                {m.materia}
              </th>
            ))}
            <th className="resultado" style={{ fontWeight: 700 }}>Média</th>
          </tr>
        </thead>
        <tbody>
          {alunos.map((al) => {
            const vals = (al.materias || []).map((m) => {
              // medias contains bimestre grades; pick the first if present
              if (m.medias && m.medias.length > 0) {
                return m.medias[0]?.media ?? m.medias[0] ?? null;
              }
              return null;
            });
            const validas = vals.filter((v) => v != null);
            const med = validas.length ? validas.reduce((a, b) => a + b, 0) / validas.length : null;
            return (
              <tr key={al.matricula_id}>
                <td className="col-aluno">
                  <span className="numero">{al.numero}</span>{al.nome}
                </td>
                {vals.map((v, i) => (
                  <td key={i} className={`resultado ${corMedia(v)}`} style={{ textAlign: 'center' }}>
                    {media(v)}
                  </td>
                ))}
                <td className={`resultado ${corMedia(med)}`} style={{ fontWeight: 700, textAlign: 'center' }}>
                  {media(med)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
