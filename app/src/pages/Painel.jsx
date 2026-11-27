import { useState } from 'react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { pct, media, corMedia } from '../util';

// ============================================================
// Painel — visão geral do coordenador/admin
// ============================================================

export default function Painel() {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);

  const { dados, carregando, erro } = useDados(
    () => rpc('painel', { p_ano_letivo: ano }),
    [ano]
  );

  if (carregando) return <Carregando msg="Carregando painel..." />;
  if (erro) return <Erro msg={erro} />;
  if (!dados) return <div className="vazio">Sem dados para {ano}.</div>;

  const { series = [], turmas = [], diarios = [], estatisticas = {} } = dados;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: 0 }}>Painel</h2>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))} style={{ padding: '0.3rem 0.6rem' }}>
          {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      {/* Cards resumo */}
      <div className="painel-cards">
        <Card titulo="Turmas" valor={estatisticas.turmas ?? turmas.length} />
        <Card titulo="Diários" valor={estatisticas.diarios ?? diarios.length} />
        <Card titulo="Alunos" valor={estatisticas.alunos ?? '—'} />
        <Card titulo="Notas lançadas" valor={estatisticas.notas_lancadas ?? '—'} />
      </div>

      {/* Progresso por série */}
      {series.length > 0 && (
        <section style={{ marginTop: '2rem' }}>
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Progresso por série</h3>
          <table className="tabela">
            <thead>
              <tr>
                <th>Série</th>
                <th>Turmas</th>
                <th>Diários</th>
                <th>Preenchimento</th>
              </tr>
            </thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.serie_id || s.nome}>
                  <td>{s.nome}</td>
                  <td>{s.turmas}</td>
                  <td>{s.diarios}</td>
                  <td>
                    <div className="barra-progresso">
                      <div
                        className="barra-progresso-fill"
                        style={{ width: pct(s.preenchimento || 0) }}
                      />
                    </div>
                    <small style={{ color: 'var(--texto-claro)' }}>{pct(s.preenchimento || 0)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Diários com notas pendentes */}
      {diarios.length > 0 && (
        <section style={{ marginTop: '2rem' }}>
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Diários</h3>
          <table className="tabela">
            <thead>
              <tr>
                <th>Matéria</th>
                <th>Série</th>
                <th>Turma</th>
                <th>Professor</th>
                <th>Preenchimento</th>
              </tr>
            </thead>
            <tbody>
              {diarios.map((d) => (
                <tr key={d.id || d.diario_id}>
                  <td>
                    <a href={`#/diario/${d.id || d.diario_id}/1`} style={{ color: 'var(--primaria)' }}>
                      {d.materia}
                    </a>
                  </td>
                  <td>{d.serie}</td>
                  <td>{d.turma}</td>
                  <td>{d.professor}</td>
                  <td>
                    <div className="barra-progresso">
                      <div
                        className="barra-progresso-fill"
                        style={{ width: pct(d.preenchimento || 0) }}
                      />
                    </div>
                    <small style={{ color: 'var(--texto-claro)' }}>{pct(d.preenchimento || 0)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Card({ titulo, valor }) {
  return (
    <div className="painel-card">
      <div className="painel-card-titulo">{titulo}</div>
      <div className="painel-card-valor">{valor}</div>
    </div>
  );
}
