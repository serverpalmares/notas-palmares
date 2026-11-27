import { useState } from 'react';
import { rpc } from '../lib/supabase';
import { useDados } from '../ui';
import { ir, nomeTurma } from '../util';

export default function Inicio() {
  const { dados: diarios, erro, carregando } = useDados(() => rpc('listar_diarios'));
  const [busca, setBusca] = useState('');

  if (carregando) return <div className="carregando"><div className="spinner" /><span>Carregando diários...</span></div>;
  if (erro) return <div className="erro-box">{erro}</div>;
  if (!diarios?.length) return <div className="vazio">Nenhum diário atribuído.</div>;

  const filtrados = diarios.filter((d) => {
    const txt = `${d.materia} ${d.serie} ${d.turma} ${d.area || ''}`.toLowerCase();
    return txt.includes(busca.toLowerCase());
  });

  // Agrupar por turma (serie_ordem + turma)
  const grupos = {};
  filtrados.forEach((d) => {
    const chave = `${d.serie_ordem || 0}|${d.turma}`;
    if (!grupos[chave]) grupos[chave] = { serie: d.serie, turma: d.turma, diarios: [] };
    grupos[chave].diarios.push(d);
  });

  const chaves = Object.keys(grupos).sort();

  return (
    <>
      <div className="cartoes-titulo">
        <h2>Meus Diários <small style={{ fontWeight: 400, fontSize: '0.8rem', color: 'var(--texto-claro)' }}>({diarios.length})</small></h2>
        <div className="busca-box">
          <input
            type="text"
            placeholder="Buscar..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      </div>

      {chaves.map((chave) => {
        const g = grupos[chave];
        const label = g.serie + (g.turma ? ' — Turma ' + g.turma : '');
        return (
          <div key={chave} className="grupo-turma">
            <h3>{label}</h3>
            <div className="cartoes">
              {g.diarios.map((d) => (
                <div
                  key={d.id}
                  className="cartao"
                  onClick={() => ir('diario', d.id, 1)}
                >
                  {d.area && <div className="cartao-area">{d.area}</div>}
                  <div className="cartao-materia">{d.materia}</div>
                  <div className="cartao-info">
                    {d.professor || ''}
                    {d.peso_bimestral != null && (
                      <span style={{ marginLeft: '0.5rem', opacity: 0.6 }}>
                        {d.peso_bimestral > 0
                          ? `${Math.round(d.peso_bimestral * 100)}/${Math.round(d.peso_continuas * 100)}`
                          : '100% cont.'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
