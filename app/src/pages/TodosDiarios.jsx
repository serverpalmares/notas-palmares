import { useMemo, useState } from 'react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { useSessao } from '../lib/sessao';

// ============================================================
// Todos os diários — coordenação (os seus) e administração (todos),
// com filtros por série, turma, área, matéria e professor.
// ============================================================

const turmaNum = (t) => String(t || '').replace(/^T/i, '');

export default function TodosDiarios() {
  const { anoVigente, anos } = useSessao();
  const [ano, setAno] = useState(anoVigente);
  const [f, setF] = useState({ serie: '', turma: '', area: '', materia: '', prof: '', busca: '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === 'serie' ? { turma: '' } : {}), ...(k === 'area' ? { materia: '' } : {}) }));

  const { dados, erro, carregando } = useDados(
    () => rpc('listar_diarios', { p_ano_letivo: ano, p_escopo: 'todos' }), [ano]);
  const todos = dados || [];

  const op = useMemo(() => {
    const uniq = (arr, key, label, ord) => {
      const m = new Map();
      arr.forEach((d) => { if (!m.has(d[key])) m.set(d[key], { v: String(d[key]), t: label(d), o: ord(d) }); });
      return [...m.values()].sort((a, b) => a.o - b.o || a.t.localeCompare(b.t));
    };
    const series = uniq(todos, 'serie_id', (d) => d.serie, (d) => d.serie_ordem);
    const turmas = uniq(todos.filter((d) => String(d.serie_id) === f.serie), 'turma_id', (d) => `Turma ${turmaNum(d.turma)}`, () => 0);
    const areas = uniq(todos, 'area_id', (d) => d.area, () => 0);
    const materias = uniq(todos.filter((d) => !f.area || String(d.area_id) === f.area), 'materia_id', (d) => d.materia, () => 0);
    const profs = [...new Set(todos.flatMap((d) => d.professores || []))].sort((a, b) => a.localeCompare(b));
    return { series, turmas, areas, materias, profs };
  }, [todos, f.serie, f.area]);

  const termo = f.busca.trim().toLowerCase();
  const lista = todos.filter((d) => (!f.serie || String(d.serie_id) === f.serie)
    && (!f.turma || String(d.turma_id) === f.turma)
    && (!f.area || String(d.area_id) === f.area)
    && (!f.materia || String(d.materia_id) === f.materia)
    && (!f.prof || (f.prof === '-' ? !(d.professores || []).length : (d.professores || []).includes(f.prof)))
    && (!termo || `${d.serie} ${d.materia} ${d.area} ${(d.professores || []).join(' ')}`.toLowerCase().includes(termo)));

  const semProf = todos.filter((d) => !(d.professores || []).length).length;
  const filtrando = Object.values(f).some(Boolean);

  return (
    <div className="pag">
      <div className="pag-cab">
        <div>
          <h1>Todos os diários</h1>
          <p className="pag-sub">
            {todos.length} diários em {ano}
            {semProf > 0 && <> · <button className="link" onClick={() => set('prof', '-')}>{semProf} sem professor</button></>}
          </p>
        </div>
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))} title="Ano letivo">
          {anos.map((a) => <option key={a} value={a}>{a}{a === anoVigente ? ' (vigente)' : ''}</option>)}
        </select>
      </div>

      <div className="chips-series">
        <button className={!f.serie ? 'ativo' : ''} onClick={() => set('serie', '')}>Todas as séries</button>
        {op.series.map((s) => (
          <button key={s.v} className={f.serie === s.v ? 'ativo' : ''} onClick={() => set('serie', s.v)}>{s.t}</button>
        ))}
      </div>

      <div className="filtros">
        {op.turmas.length > 1 && (
          <select value={f.turma} onChange={(e) => set('turma', e.target.value)}>
            <option value="">Todas as turmas</option>
            {op.turmas.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
          </select>
        )}
        <select value={f.area} onChange={(e) => set('area', e.target.value)}>
          <option value="">Todas as áreas</option>
          {op.areas.map((a) => <option key={a.v} value={a.v}>{a.t}</option>)}
        </select>
        <select value={f.materia} onChange={(e) => set('materia', e.target.value)}>
          <option value="">Todas as matérias</option>
          {op.materias.map((m) => <option key={m.v} value={m.v}>{m.t}</option>)}
        </select>
        <select value={f.prof} onChange={(e) => set('prof', e.target.value)}>
          <option value="">Todos os professores</option>
          <option value="-">— Sem professor —</option>
          {op.profs.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input placeholder="Buscar…" value={f.busca} onChange={(e) => set('busca', e.target.value)} />
        {filtrando && <button className="link" onClick={() => setF({ serie: '', turma: '', area: '', materia: '', prof: '', busca: '' })}>Limpar filtros</button>}
      </div>

      {carregando && !dados && <Carregando msg="Carregando diários..." />}
      {erro && <Erro msg={erro} />}

      {dados && (
        <div className="tabela-wrap">
          <table className="tabela tabela-diarios">
            <thead>
              <tr><th>Série / turma</th><th>Área</th><th>Matéria</th><th>Professor(es)</th></tr>
            </thead>
            <tbody>
              {lista.map((d) => (
                <tr key={d.id} className="clicavel" onClick={() => { location.hash = `#/turma/${d.id}`; }}>
                  <td>{d.serie}{d.turmas_na_serie > 1 && <span className="cinza"> · Turma {turmaNum(d.turma)}</span>}</td>
                  <td className="cinza">{d.area}</td>
                  <td><b>{d.materia}</b></td>
                  <td>{(d.professores || []).length ? d.professores.join(', ') : <span className="tag-alerta">sem professor</span>}</td>
                </tr>
              ))}
              {!lista.length && <tr><td colSpan={4} className="vazio-linha">Nenhum diário com esses filtros.</td></tr>}
            </tbody>
          </table>
          <div className="rodape-tabela">{lista.length} de {todos.length} diários</div>
        </div>
      )}
    </div>
  );
}
