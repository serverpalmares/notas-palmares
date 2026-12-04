import { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { useSessao, rotuloTurma } from '../lib/sessao';
import { novaPlanilha, baixarPlanilha, registrarExportacao } from '../lib/exportar';
import { xlsxMapa } from '../lib/relatorios';

// ============================================================
// Mapa da turma — alunos × matérias (média final do bimestre ou anual)
// Coordenação e administração. Exporta PDF (impressão em paisagem).
// ============================================================

const f1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const media = (v) => (v === null || v === undefined ? '' : f1.format(Number(v)));
const mediaDe = (vals) => { const v = vals.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + Number(b), 0) / v.length : null; };
const SITUACAO = { transferido: 'Transferido', desistente: 'Desistente', trancado: 'Trancado' };

export default function MapaTurma() {
  const { anoVigente, anos, perfil } = useSessao();
  const [gerando, setGerando] = useState(false);
  const toast = useToast();
  const [ano, setAno] = useState(anoVigente);
  const [turmaId, setTurmaId] = useState('');
  const [periodo, setPeriodo] = useState('1'); // '1'..'4' | 'anual'

  // Turmas que a pessoa pode ver = turmas dos diários visíveis
  const lista = useDados(() => rpc('listar_diarios', { p_ano_letivo: ano, p_escopo: 'todos' }), [ano]);
  const turmas = useMemo(() => {
    const m = new Map();
    (lista.dados || []).forEach((d) => {
      if (!m.has(d.turma_id)) m.set(d.turma_id, { id: String(d.turma_id), nome: rotuloTurma(d.serie, d.turma, d.turmas_na_serie), ordem: d.serie_ordem, turma: d.turma });
    });
    return [...m.values()].sort((a, b) => a.ordem - b.ordem || a.turma.localeCompare(b.turma));
  }, [lista.dados]);

  useEffect(() => { setTurmaId(''); }, [ano]);

  const mapa = useDados(async () => {
    if (!turmaId) return null;
    const r = periodo === 'todos'
      ? await rpc('mapa_turma_todos', { p_turma_id: Number(turmaId) })
      : await rpc('mapa_turma', { p_turma_id: Number(turmaId), p_bimestre: periodo === 'anual' ? null : Number(periodo) });
    if (r?.ok === false) throw new Error(r.erro);
    return r;
  }, [turmaId, periodo]);

  const rotuloPeriodo = periodo === 'anual' ? 'Média anual' : periodo === 'todos' ? 'Todos os bimestres' : `${periodo}º bimestre`;

  async function exportarExcel() {
    const t = mapa.dados?.turma;
    setGerando(true);
    try {
      const wb = await novaPlanilha();
      xlsxMapa(wb, mapa.dados, periodo, { ano, rotuloPeriodo, autor: perfil?.nome });
      await baixarPlanilha(wb, `Boletim da turma - ${rotuloTurma(t.serie, t.nome, t.turmas_na_serie)} - ${rotuloPeriodo} - ${ano}`);
      registrarExportacao('boletim_turma', 'xlsx', { turma_id: t.id, periodo });
    } catch (e) { console.error(e); toast.erro('Não foi possível gerar a planilha: ' + e.message); }
    setGerando(false);
  }

  function exportarPdf() {
    const t = mapa.dados?.turma;
    registrarExportacao('boletim_turma', 'pdf', { turma_id: t?.id, periodo });
    const titulo = document.title;
    document.title = `Mapa da turma - ${t ? rotuloTurma(t.serie, t.nome, t.turmas_na_serie) : ''} - ${rotuloPeriodo} - ${ano}`;
    window.print();
    setTimeout(() => { document.title = titulo; }, 500);
  }

  return (
    <div className="pag mapa-pag">
      <div className="pag-cab nao-imprimir">
        <div>
          <h1>Mapa da turma</h1>
          <p className="pag-sub">Média final de cada matéria por aluno</p>
        </div>
        {mapa.dados && (
          <div className="botoes-exportar">
            <button className="btn btn-primario" onClick={exportarPdf}><FileDown size={16} style={{ verticalAlign: '-3px' }} /> Exportar PDF</button>
            <button className="btn btn-primario btn-excel" onClick={exportarExcel} disabled={gerando}><FileSpreadsheet size={16} style={{ verticalAlign: '-3px' }} /> {gerando ? 'Gerando…' : 'Exportar Excel'}</button>
          </div>
        )}
      </div>

      <div className="filtros nao-imprimir">
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))} title="Ano letivo">
          {anos.map((a) => <option key={a} value={a}>{a}{a === anoVigente ? ' (vigente)' : ''}</option>)}
        </select>
        <select value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
          <option value="">{lista.carregando ? 'Carregando turmas…' : 'Selecione a turma'}</option>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <div className="bimestre-tabs">
          {['1', '2', '3', '4'].map((b) => <button key={b} className={periodo === b ? 'ativo' : ''} onClick={() => setPeriodo(b)}>{b}º bim</button>)}
          <button className={periodo === 'anual' ? 'ativo' : ''} onClick={() => setPeriodo('anual')}>Anual</button>
          <button className={periodo === 'todos' ? 'ativo' : ''} onClick={() => setPeriodo('todos')}>Todos</button>
        </div>
      </div>

      {lista.erro && <Erro msg={lista.erro} />}
      {!turmaId && <div className="vazio nao-imprimir">Selecione uma turma para ver o mapa.</div>}
      {turmaId && mapa.carregando && !mapa.dados && <Carregando msg="Calculando médias..." />}
      {turmaId && mapa.erro && <Erro msg={mapa.erro} />}
      {turmaId && mapa.dados && (periodo === 'todos'
        ? <TabelaTodos mapa={mapa.dados} rotuloPeriodo={rotuloPeriodo} ano={ano} />
        : <TabelaMapa mapa={mapa.dados} rotuloPeriodo={rotuloPeriodo} ano={ano} />)}
    </div>
  );
}

export function TabelaMapa({ mapa, rotuloPeriodo, ano }) {
  const { alunos = [], materias = [], valores = [], turma } = mapa;
  const val = useMemo(() => {
    const m = {};
    valores.forEach(([d, mat, v]) => { (m[mat] ||= {})[d] = v; });
    return m;
  }, [valores]);

  if (!alunos.length) return <div className="vazio">Nenhum aluno nesta turma.</div>;
  if (!materias.length) return <div className="vazio">Nenhuma matéria na matriz desta turma.</div>;

  const titulo = rotuloTurma(turma.serie, turma.nome, turma.turmas_na_serie);

  return (
    <div className="mapa-area">
      <div className="mapa-titulo-impressao">
        <b>Colégio Palmares</b> · Mapa da turma · {titulo} · {rotuloPeriodo} · {ano}
      </div>
      <div className="grade-wrap">
        <table className="grade mapa">
          <thead>
            <tr>
              <th className="col-num">Nº</th>
              <th className="col-aluno">Aluno</th>
              {materias.map((m) => (
                <th key={m.diario_id} className="col-mat" title={`${m.materia} (${m.area})`}>
                  <span className="vert">{m.materia}</span>
                </th>
              ))}
              <th className="col-mat col-geral" title="Média das matérias com nota"><span className="vert">Média geral</span></th>
              <th className="col-mat col-abaixo" title="Matérias com média abaixo de 50"><span className="vert">Abaixo de 50</span></th>
            </tr>
          </thead>
          <tbody>
            {alunos.map((al) => {
              const inativo = al.situacao !== 'ativo';
              const linha = val[al.matricula_id] || {};
              const abaixo = materias.filter((m) => linha[m.diario_id] != null && Number(linha[m.diario_id]) < 50).length;
              const geral = mediaDe(materias.map((m) => linha[m.diario_id]));
              return (
                <tr key={al.matricula_id} className={inativo ? 'inativo' : ''}>
                  <td className="col-num">{al.numero}</td>
                  <td className="col-aluno"><a href={`#/aluno/${al.matricula_id}`} title="Abrir boletim do aluno">{al.nome}</a>{inativo && <span className="sit"> · {SITUACAO[al.situacao] || al.situacao}</span>}</td>
                  {materias.map((m) => {
                    const v = linha[m.diario_id];
                    return <td key={m.diario_id} className={`nota ${v != null && Number(v) < 50 ? 'abaixo' : ''}`}>{media(v)}</td>;
                  })}
                  <td className={`nota col-geral ${geral != null && geral < 50 ? 'abaixo' : ''}`}>{media(geral)}</td>
                  <td className={`nota col-abaixo ${abaixo ? 'abaixo' : ''}`}>{inativo ? '' : abaixo || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ajuda-rodape">Médias abaixo de 50 em destaque. Célula vazia = sem nota lançada. No “Anual”, a nota já considera a recuperação final e o conselho final.</p>
    </div>
  );
}

// Todos os bimestres: para cada matéria 1º, 2º, 3º, 4º e Anual; no fim, a média geral do aluno em cada período
const PER = ['1º', '2º', '3º', '4º', 'An.'];
export function TabelaTodos({ mapa, rotuloPeriodo, ano }) {
  const { alunos = [], materias = [], valores = [], turma } = mapa;
  const val = useMemo(() => {
    const m = {};
    valores.forEach(([d, mat, ...v]) => { (m[mat] ||= {})[d] = v; });
    return m;
  }, [valores]);
  if (!alunos.length) return <div className="vazio">Nenhum aluno nesta turma.</div>;
  if (!materias.length) return <div className="vazio">Nenhuma matéria na matriz desta turma.</div>;
  const titulo = rotuloTurma(turma.serie, turma.nome, turma.turmas_na_serie);
  const cel = (v, k, extra = '') => <td key={k} className={`nota ${extra} ${v != null && Number(v) < 50 ? 'abaixo' : ''}`}>{media(v)}</td>;

  return (
    <div className="mapa-area">
      <div className="mapa-titulo-impressao">
        <b>Colégio Palmares</b> · Mapa da turma · {titulo} · {rotuloPeriodo} · {ano}
      </div>
      <div className="grade-wrap">
        <table className="grade mapa todos">
          <thead>
            <tr>
              <th className="col-num" rowSpan={2}>Nº</th>
              <th className="col-aluno" rowSpan={2}>Aluno</th>
              {materias.map((m) => <th key={m.diario_id} colSpan={5} className="grupo-mat" title={`${m.materia} (${m.area})`}>{m.materia}</th>)}
              <th colSpan={5} className="grupo-mat geral">Média geral</th>
            </tr>
            <tr>
              {[...materias, { diario_id: 'g' }].flatMap((m) => PER.map((p, i) => <th key={`${m.diario_id}-${i}`} className={`sub ${i === 4 ? 'sub-anual' : ''}`}>{p}</th>))}
            </tr>
          </thead>
          <tbody>
            {alunos.map((al) => {
              const inativo = al.situacao !== 'ativo';
              const linha = val[al.matricula_id] || {};
              const geral = [0, 1, 2, 3, 4].map((i) => mediaDe(materias.map((m) => linha[m.diario_id]?.[i])));
              return (
                <tr key={al.matricula_id} className={inativo ? 'inativo' : ''}>
                  <td className="col-num">{al.numero}</td>
                  <td className="col-aluno"><a href={`#/aluno/${al.matricula_id}`} title="Abrir boletim do aluno">{al.nome}</a>{inativo && <span className="sit"> · {SITUACAO[al.situacao] || al.situacao}</span>}</td>
                  {materias.flatMap((m) => [0, 1, 2, 3, 4].map((i) => cel(linha[m.diario_id]?.[i], `${m.diario_id}-${i}`, i === 4 ? 'sub-anual' : '')))}
                  {geral.map((v, i) => cel(v, `g-${i}`, `col-geral ${i === 4 ? 'sub-anual' : ''}`))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ajuda-rodape">Para cada matéria: média final do 1º ao 4º bimestre e o resultado do ano (An.), já com recuperação final e conselho final. Média geral = média das matérias com nota. Clique no nome para abrir o boletim do aluno.</p>
    </div>
  );
}
