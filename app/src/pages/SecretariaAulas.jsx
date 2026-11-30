import { useEffect, useMemo, useState } from 'react';
import { rpc, tabela } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { useSessao } from '../lib/sessao';

// ============================================================
// Secretaria → Horários (grade de cada turma) e Calendário (exceções)
// ============================================================

async function chamar(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

const DIAS = [[1, 'Segunda'], [2, 'Terça'], [3, 'Quarta'], [4, 'Quinta'], [5, 'Sexta']];
const dataBR = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : '—');
const diaSemana = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short' });

function SeletorAno({ ano, setAno }) {
  const { anos, anoVigente } = useSessao();
  return (
    <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
      {anos.map((a) => <option key={a} value={a}>{a}{a === anoVigente ? ' (vigente)' : ''}</option>)}
    </select>
  );
}

/* ------------------------------ Horários ------------------------------ */
export function Horarios() {
  const toast = useToast();
  const { anoVigente } = useSessao();
  const [ano, setAno] = useState(anoVigente);
  const [turmaId, setTurmaId] = useState('');
  const [linhas, setLinhas] = useState(6);
  const [ocupado, setOcupado] = useState(false);

  const turmasQ = useDados(() => tabela('turmas', (q) => q.select('id, nome, serie_id, ativa, series(nome, ordem)').eq('ano_letivo', ano).eq('ativa', true)), [ano]);
  const turmas = useMemo(() => {
    const l = turmasQ.dados || [];
    const qtd = {}; l.forEach((t) => { qtd[t.serie_id] = (qtd[t.serie_id] || 0) + 1; });
    return [...l].sort((a, b) => (a.series?.ordem ?? 99) - (b.series?.ordem ?? 99) || a.nome.localeCompare(b.nome))
      .map((t) => ({ ...t, rotulo: qtd[t.serie_id] > 1 ? `${t.series?.nome} – Turma ${String(t.nome).replace(/^T/i, '')}` : t.series?.nome }));
  }, [turmasQ.dados]);
  useEffect(() => { setTurmaId(''); }, [ano]);

  const q = useDados(() => (turmaId ? chamar('quadro_turma', { p_turma_id: Number(turmaId) }) : Promise.resolve(null)), [turmaId]);
  const [grade, setGrade] = useState({});
  useEffect(() => {
    if (!q.dados) return;
    const g = {}; let max = 6;
    q.dados.aulas.forEach(([d, h, di]) => { g[`${d}|${h}`] = di; if (h > max) max = h; });
    setGrade(g); setLinhas(max);
  }, [q.dados]);

  const editar = !!q.dados?.editar;
  const diarios = q.dados?.diarios || [];
  const nome = Object.fromEntries(diarios.map((d) => [d.id, d.materia]));

  async function definir(dia, h, valor) {
    const diarioId = valor ? Number(valor) : null;
    const k = `${dia}|${h}`;
    const antes = grade[k];
    setGrade((g) => { const n = { ...g }; if (diarioId) n[k] = diarioId; else delete n[k]; return n; });
    setOcupado(true);
    try { await chamar('quadro_definir', { p_turma_id: Number(turmaId), p_dia: dia, p_horario: h, p_diario_id: diarioId }); }
    catch (e) { toast.erro(e.message); setGrade((g) => { const n = { ...g }; if (antes) n[k] = antes; else delete n[k]; return n; }); }
    setOcupado(false);
  }

  const porMateria = {};
  Object.values(grade).forEach((di) => { porMateria[di] = (porMateria[di] || 0) + 1; });
  const ultimaVazia = DIAS.every(([d]) => !grade[`${d}|${linhas}`]);

  return (
    <div>
      <p className="ajuda">Monte a grade semanal de cada turma: em cada aula, escolha a matéria. As aulas de cada diário (para chamada e plano) saem daqui, combinadas com o calendário e as datas dos bimestres.</p>
      <div className="filtros">
        <SeletorAno ano={ano} setAno={setAno} />
        <select value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
          <option value="">{turmasQ.carregando ? 'Carregando…' : 'Selecione a turma'}</option>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        {ocupado && <small className="cinza">salvando…</small>}
      </div>
      {turmasQ.erro && <Erro msg={turmasQ.erro} />}
      {!turmaId && <div className="vazio">Selecione uma turma para montar o horário.</div>}
      {turmaId && q.carregando && !q.dados && <Carregando />}
      {turmaId && q.erro && <Erro msg={q.erro} />}
      {turmaId && q.dados && (
        <>
          {!diarios.length && <div className="aviso aviso-warn">Esta turma ainda não tem matérias (veja a Matriz curricular).</div>}
          <div className="horario-wrap">
            <table className="tabela horario">
              <thead><tr><th className="num">Aula</th>{DIAS.map(([d, t]) => <th key={d}>{t}</th>)}</tr></thead>
              <tbody>
                {Array.from({ length: linhas }, (_, i) => i + 1).map((h) => (
                  <tr key={h}>
                    <td className="num"><b>{h}ª</b></td>
                    {DIAS.map(([d]) => {
                      const v = grade[`${d}|${h}`] || '';
                      return (
                        <td key={d} className={v ? 'cheio' : ''}>
                          {editar ? (
                            <select value={v} onChange={(e) => definir(d, h, e.target.value)}>
                              <option value="">—</option>
                              {diarios.map((di) => <option key={di.id} value={di.id}>{di.materia}</option>)}
                            </select>
                          ) : (nome[v] || '—')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editar && (
            <div className="form linha" style={{ marginTop: 10 }}>
              <button className="btn" onClick={() => setLinhas((n) => Math.min(12, n + 1))} disabled={linhas >= 12}>+ aula por dia</button>
              <button className="btn" onClick={() => setLinhas((n) => Math.max(1, n - 1))} disabled={linhas <= 1 || !ultimaVazia} title={ultimaVazia ? '' : 'Esvazie a última linha antes de removê-la'}>− aula por dia</button>
            </div>
          )}
          <h3>Aulas por semana</h3>
          <div className="chips-resumo">
            {diarios.map((di) => (
              <span key={di.id} className={`chip-resumo ${porMateria[di.id] ? '' : 'zero'}`}>{di.materia}: <b>{porMateria[di.id] || 0}</b></span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------ Calendário ------------------------------ */
const TIPOS = [
  ['feriado', 'Feriado'], ['recesso', 'Recesso'], ['conselho', 'Conselho de classe (sem aula)'],
  ['reuniao', 'Reunião (sem aula)'], ['evento', 'Outro dia sem aula'], ['aula', 'Dia letivo extra (ex.: sábado)'],
];
const nomeTipo = Object.fromEntries(TIPOS);

export function Calendario() {
  const toast = useToast();
  const { anoVigente, isAdmin } = useSessao();
  const [ano, setAno] = useState(anoVigente);
  const q = useDados(() => chamar('calendario_ano', { p_ano: ano }), [ano]);
  const [novo, setNovo] = useState({ data: '', tipo: 'feriado', descricao: '', horario_de: '1' });
  const [salvando, setSalvando] = useState(false);

  const editar = !!q.dados?.editar;

  async function adicionar(e) {
    e.preventDefault();
    if (!novo.data) { toast.erro('Informe a data.'); return; }
    setSalvando(true);
    try {
      await chamar('calendario_definir', { p_ano: ano, p_data: novo.data, p_tipo: novo.tipo, p_descricao: novo.descricao || null,
                                           p_horario_de: novo.tipo === 'aula' ? Number(novo.horario_de) : null });
      toast.ok('Data registrada.');
      setNovo({ ...novo, data: '', descricao: '' });
      q.recarregar();
    } catch (err) { toast.erro(err.message); }
    setSalvando(false);
  }
  async function remover(x) {
    if (!window.confirm(`Remover ${dataBR(x.data)} (${nomeTipo[x.tipo] || x.tipo}) do calendário?`)) return;
    try { await chamar('calendario_remover', { p_id: x.id }); q.recarregar(); } catch (err) { toast.erro(err.message); }
  }

  return (
    <div>
      <p className="ajuda">De segunda a sexta, todo dia dentro das datas do bimestre é letivo. Aqui você marca só as <b>exceções</b>: feriados, recessos e outros dias sem aula, e os dias letivos extras (por exemplo, um sábado que segue o horário de segunda).</p>
      <div className="filtros"><SeletorAno ano={ano} setAno={setAno} /></div>
      {q.carregando && !q.dados && <Carregando />}
      {q.erro && <Erro msg={q.erro} />}
      {q.dados && (
        <>
          <h3>Bimestres de {ano}</h3>
          <table className="tabela" style={{ maxWidth: 640 }}>
            <thead><tr><th>Bimestre</th><th>Início</th><th>Fim</th><th className="num">Dias letivos</th></tr></thead>
            <tbody>
              {q.dados.periodos.map((p) => (
                <tr key={p.bimestre}><td>{p.bimestre}º</td><td>{dataBR(p.inicio)}</td><td>{dataBR(p.fim)}</td>
                  <td className="num">{p.dias_letivos ?? <span className="tag-alerta">sem datas</span>}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="ajuda" style={{ marginTop: 6 }}>As datas de início e fim dos bimestres são definidas pelo administrador{isAdmin ? <> em <a href="#/admin/periodos">Administração → Bimestres e prazos</a></> : ''}.</p>

          <h3>Exceções</h3>
          {editar && (
            <form className="form linha" onSubmit={adicionar}>
              <input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} />
              <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>
                {TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
              {novo.tipo === 'aula' && (
                <label>segue o horário de
                  <select value={novo.horario_de} onChange={(e) => setNovo({ ...novo, horario_de: e.target.value })}>
                    {DIAS.map(([d, t]) => <option key={d} value={d}>{t}</option>)}
                  </select>
                </label>
              )}
              <input placeholder="Descrição (ex.: Carnaval)" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} style={{ flex: 2 }} />
              <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Adicionar'}</button>
            </form>
          )}
          <table className="tabela" style={{ maxWidth: 820 }}>
            <thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th></th></tr></thead>
            <tbody>
              {q.dados.excecoes.map((x) => (
                <tr key={x.id}>
                  <td>{dataBR(x.data)} <span className="cinza pequeno">{diaSemana(x.data)}</span></td>
                  <td>{x.tipo === 'aula' ? <span className="tag-ok">Letivo extra · horário de {DIAS.find(([d]) => d === x.horario_de)?.[1]}</span> : nomeTipo[x.tipo] || x.tipo}</td>
                  <td>{x.descricao || ''}</td>
                  <td className="acoes">{editar && <button className="btn pequeno perigo" onClick={() => remover(x)}>Remover</button>}</td>
                </tr>
              ))}
              {!q.dados.excecoes.length && <tr><td colSpan={4} className="vazio">Nenhuma exceção cadastrada em {ano}.</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
