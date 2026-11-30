import { useEffect, useMemo, useState } from 'react';
import { FileDown } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useDados, Carregando, Erro } from '../ui';
import { useSessao, rotuloTurma } from '../lib/sessao';

// ============================================================
// Mapa da turma — alunos × matérias (média final do bimestre ou anual)
// Coordenação e administração. Exporta PDF (impressão em paisagem).
// ============================================================

const f1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const media = (v) => (v === null || v === undefined ? '' : f1.format(Number(v)));
const SITUACAO = { transferido: 'Transferido', desistente: 'Desistente', trancado: 'Trancado' };

export default function MapaTurma() {
  const { anoVigente, anos } = useSessao();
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
    const r = await rpc('mapa_turma', { p_turma_id: Number(turmaId), p_bimestre: periodo === 'anual' ? null : Number(periodo) });
    if (r?.ok === false) throw new Error(r.erro);
    return r;
  }, [turmaId, periodo]);

  const rotuloPeriodo = periodo === 'anual' ? 'Média anual' : `${periodo}º bimestre`;

  function exportarPdf() {
    const t = mapa.dados?.turma;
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
        {mapa.dados && <button className="btn btn-primario" onClick={exportarPdf}><FileDown size={16} style={{ verticalAlign: '-3px' }} /> Exportar PDF</button>}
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
        </div>
      </div>

      {lista.erro && <Erro msg={lista.erro} />}
      {!turmaId && <div className="vazio nao-imprimir">Selecione uma turma para ver o mapa.</div>}
      {turmaId && mapa.carregando && !mapa.dados && <Carregando msg="Calculando médias..." />}
      {turmaId && mapa.erro && <Erro msg={mapa.erro} />}
      {turmaId && mapa.dados && <TabelaMapa mapa={mapa.dados} rotuloPeriodo={rotuloPeriodo} ano={ano} />}
    </div>
  );
}

function TabelaMapa({ mapa, rotuloPeriodo, ano }) {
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
              <th className="col-mat col-abaixo" title="Matérias com média abaixo de 50"><span className="vert">Abaixo de 50</span></th>
            </tr>
          </thead>
          <tbody>
            {alunos.map((al) => {
              const inativo = al.situacao !== 'ativo';
              const linha = val[al.matricula_id] || {};
              const abaixo = materias.filter((m) => linha[m.diario_id] != null && Number(linha[m.diario_id]) < 50).length;
              return (
                <tr key={al.matricula_id} className={inativo ? 'inativo' : ''}>
                  <td className="col-num">{al.numero}</td>
                  <td className="col-aluno">{al.nome}{inativo && <span className="sit"> · {SITUACAO[al.situacao] || al.situacao}</span>}</td>
                  {materias.map((m) => {
                    const v = linha[m.diario_id];
                    return <td key={m.diario_id} className={`nota ${v != null && Number(v) < 50 ? 'abaixo' : ''}`}>{media(v)}</td>;
                  })}
                  <td className={`nota col-abaixo ${abaixo ? 'abaixo' : ''}`}>{inativo ? '' : abaixo || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ajuda-rodape">Médias abaixo de 50 em destaque. Célula vazia = sem nota lançada.</p>
    </div>
  );
}
