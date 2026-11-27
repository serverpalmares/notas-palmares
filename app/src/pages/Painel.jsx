import { useState } from 'react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';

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

  const series = dados.series || [];

  // Estatísticas agregadas
  let totalTurmas = 0;
  let totalDiarios = 0;
  let totalAlunos = 0;
  for (const s of series) {
    const turmas = s.turmas || [];
    totalTurmas += turmas.length;
    for (const t of turmas) {
      totalDiarios += t.diarios || 0;
      totalAlunos += t.alunos_ativos || 0;
    }
  }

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
        <Card titulo="Séries" valor={series.length} />
        <Card titulo="Turmas" valor={totalTurmas} />
        <Card titulo="Diários" valor={totalDiarios} />
        <Card titulo="Alunos ativos" valor={totalAlunos} />
      </div>

      {/* Detalhe por série */}
      {series.length > 0 && (
        <section style={{ marginTop: '2rem' }}>
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Por série</h3>
          <table className="tabela">
            <thead>
              <tr>
                <th>Série</th>
                <th>Segmento</th>
                <th>Turmas</th>
                <th>Diários</th>
                <th>Alunos</th>
              </tr>
            </thead>
            <tbody>
              {series.map((s) => {
                const turmas = s.turmas || [];
                const diarios = turmas.reduce((acc, t) => acc + (t.diarios || 0), 0);
                const alunos = turmas.reduce((acc, t) => acc + (t.alunos_ativos || 0), 0);
                return (
                  <tr key={s.id}>
                    <td>{s.nome}</td>
                    <td>{s.segmento || '—'}</td>
                    <td>{turmas.length}</td>
                    <td>{diarios}</td>
                    <td>{alunos}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* Detalhe por turma */}
      {totalTurmas > 0 && (
        <section style={{ marginTop: '2rem' }}>
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Por turma</h3>
          <table className="tabela">
            <thead>
              <tr>
                <th>Série</th>
                <th>Turma</th>
                <th>Diários</th>
                <th>Alunos ativos</th>
              </tr>
            </thead>
            <tbody>
              {series.flatMap((s) =>
                (s.turmas || []).map((t) => (
                  <tr key={t.id}>
                    <td>{s.nome}</td>
                    <td>{t.nome}</td>
                    <td>{t.diarios}</td>
                    <td>{t.alunos_ativos}</td>
                  </tr>
                ))
              )}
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
