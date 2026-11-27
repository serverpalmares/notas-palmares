import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { rpc } from '../lib/supabase';
import { ir, media, num, pct, lerNota, mostrarNota, corMedia, BLOCOS, dataBR, dataHoraBR } from '../util';
import { Modal, useToast, Carregando } from '../ui';

// ============================================================
// Diário — planilha de notas estilo v0.1
// ============================================================

export default function Diario({ diarioId, bimestreInicial }) {
  const toast = useToast();
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [bimestre, setBimestre] = useState(Number(bimestreInicial) || 1);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const d = await rpc('carregar_diario', { p_diario_id: diarioId });
      setDados(d);
    } catch (e) {
      toast.erro('Erro ao carregar diário: ' + e.message);
    } finally {
      setCarregando(false);
    }
  }, [diarioId, toast]);

  useEffect(() => { carregar(); }, [carregar]);

  if (!diarioId) return <div className="vazio">Selecione um diário.</div>;
  if (carregando) return <Carregando msg="Carregando diário..." />;
  if (!dados) return <div className="erro-box">Diário não encontrado.</div>;

  return (
    <>
      <Cabecalho dados={dados} bimestre={bimestre} setBimestre={setBimestre} />
      {bimestre <= 4 ? (
        <Bimestre
          key={`${diarioId}-${bimestre}`}
          dados={dados}
          bimestre={bimestre}
          diarioId={diarioId}
          recarregar={carregar}
        />
      ) : (
        <Anual dados={dados} />
      )}
    </>
  );
}

// ============================================================
// Cabeçalho
// ============================================================

function Cabecalho({ dados, bimestre, setBimestre }) {
  const info = dados.info || {};
  return (
    <div className="diario-cabecalho">
      <div className="diario-titulo">
        <a href="#/" className="diario-voltar">← Voltar</a>
        <h2>{info.materia}</h2>
        <small>{info.serie} — Turma {info.turma} · {info.ano_letivo}</small>
      </div>
      <div className="bimestre-tabs">
        {[1, 2, 3, 4].map((b) => (
          <button
            key={b}
            className={bimestre === b ? 'ativo' : ''}
            onClick={() => setBimestre(b)}
          >
            {b}º Bim
          </button>
        ))}
        <button
          className={bimestre === 5 ? 'ativo' : ''}
          onClick={() => setBimestre(5)}
        >
          Anual
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Bimestre — edição de notas
// ============================================================

function Bimestre({ dados, bimestre, diarioId, recarregar }) {
  const toast = useToast();
  const [edits, setEdits] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [modalPacotes, setModalPacotes] = useState(null);
  const [modalAval, setModalAval] = useState(null);
  const [modalAjuste, setModalAjuste] = useState(null);
  const [modalDetalhe, setModalDetalhe] = useState(null);

  const alunos = dados.alunos || [];
  const todasAval = dados.avaliacoes || [];
  const notas = dados.notas || {};
  const medias = dados.medias || {};
  const periodoAberto = dados.periodo_aberto !== false;
  const pesos = dados.pesos || {};

  // Avaliações deste bimestre, agrupadas por bloco
  const avalBim = todasAval.filter((a) => a.bimestre === bimestre);
  const porBloco = {};
  avalBim.forEach((a) => {
    const bl = a.bloco || a.pacote?.[0] || 'C';
    if (!porBloco[bl]) porBloco[bl] = [];
    porBloco[bl].push(a);
  });

  // Coluna de resultados
  const colsResultado = ['Prova bim.', 'Contínuas', 'Recup.', 'Calculada', 'Acrésc.', 'Conselho', 'Bônus', 'Final'];

  function notaAtual(mId, aId) {
    const k = `${mId}_${aId}`;
    if (edits[k] !== undefined) return edits[k];
    return notas[k]?.valor ?? null;
  }

  function editarNota(mId, aId, valor) {
    const k = `${mId}_${aId}`;
    setEdits((p) => ({ ...p, [k]: valor }));
  }

  async function salvar() {
    const arr = Object.entries(edits).map(([k, valor]) => {
      const [mId, aId] = k.split('_');
      return { matricula_id: Number(mId), avaliacao_id: Number(aId), valor };
    });
    if (!arr.length) { toast.info('Nenhuma alteração.'); return; }
    setSalvando(true);
    try {
      await rpc('salvar_notas', { p_diario_id: diarioId, p_bimestre: bimestre, p_notas: arr });
      toast.ok(`${arr.length} nota(s) salva(s).`);
      setEdits({});
      await recarregar();
    } catch (e) {
      toast.erro('Erro ao salvar: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  function exportarCsv() {
    const sep = ';';
    const linhas = [];
    const header = ['Nº', 'Aluno', ...avalBim.map((a) => a.nome || a.pacote), ...colsResultado];
    linhas.push(header.join(sep));
    alunos.forEach((al) => {
      const m = medias[al.matricula_id]?.[bimestre] || {};
      const cols = [
        al.numero,
        al.nome,
        ...avalBim.map((a) => mostrarNota(notaAtual(al.matricula_id, a.id))),
        ...colsResultado.map(() => ''), // resultados simplificados
      ];
      linhas.push(cols.join(sep));
    });
    const bom = '﻿';
    const blob = new Blob([bom + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diario_${diarioId}_bim${bimestre}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const temEdits = Object.keys(edits).length > 0;

  return (
    <>
      {/* Avisos de pacotes */}
      <AvisosBlocos porBloco={porBloco} dados={dados} bimestre={bimestre} />

      {/* Ações */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        {periodoAberto && (
          <>
            <button className="btn btn-primario" onClick={salvar} disabled={salvando || !temEdits}>
              {salvando ? 'Salvando...' : `Salvar${temEdits ? ` (${Object.keys(edits).length})` : ''}`}
            </button>
            <button className="btn btn-secundario" onClick={() => setModalAval({ bimestre })}>
              + Avaliação
            </button>
          </>
        )}
        <button className="btn btn-secundario" onClick={exportarCsv}>Exportar CSV</button>
      </div>

      {/* Grade */}
      <div className="grade-wrap">
        <Grade
          alunos={alunos}
          porBloco={porBloco}
          avalBim={avalBim}
          notas={notas}
          medias={medias}
          edits={edits}
          bimestre={bimestre}
          periodoAberto={periodoAberto}
          notaAtual={notaAtual}
          editarNota={editarNota}
          onClickPacote={(bl) => setModalPacotes({ bloco: bl, bimestre })}
          onClickAval={(av) => setModalAval(av)}
          onClickAjuste={(al) => setModalAjuste(al)}
          onClickDetalhe={(al) => setModalDetalhe(al)}
        />
        <div className="legenda">
          <span><kbd>Enter</kbd> próxima linha</span>
          <span><kbd>Tab</kbd> próximo campo</span>
          <span><kbd>↑↓←→</kbd> navegar</span>
          <span>Cole do Excel</span>
        </div>
      </div>

      {/* Modais */}
      {modalPacotes && (
        <ModalPacotes
          dados={dados}
          diarioId={diarioId}
          config={modalPacotes}
          fechar={() => setModalPacotes(null)}
          recarregar={recarregar}
        />
      )}
      {modalAval && (
        <ModalAvaliacao
          dados={dados}
          diarioId={diarioId}
          config={modalAval}
          fechar={() => setModalAval(null)}
          recarregar={recarregar}
        />
      )}
      {modalAjuste && (
        <ModalAjuste
          aluno={modalAjuste}
          diarioId={diarioId}
          bimestre={bimestre}
          medias={medias}
          fechar={() => setModalAjuste(null)}
          recarregar={recarregar}
        />
      )}
      {modalDetalhe && (
        <ModalDetalhe
          aluno={modalDetalhe}
          diarioId={diarioId}
          bimestre={bimestre}
          dados={dados}
          fechar={() => setModalDetalhe(null)}
        />
      )}
    </>
  );
}

// ============================================================
// Grade — tabela estilo planilha
// ============================================================

function Grade({ alunos, porBloco, avalBim, notas, medias, edits, bimestre, periodoAberto, notaAtual, editarNota, onClickPacote, onClickAval, onClickAjuste, onClickDetalhe }) {
  const tabelaRef = useRef(null);
  const blocos = ['B', 'C', 'R'];

  // Keyboard navigation
  function navegar(e, rowIdx, colIdx) {
    if (!tabelaRef.current) return;
    const inputs = tabelaRef.current.querySelectorAll('input.nota');
    const cols = avalBim.length;
    if (!cols) return;
    let nextRow = rowIdx, nextCol = colIdx;

    if (e.key === 'Enter') { e.preventDefault(); nextRow = rowIdx + 1; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); nextRow = rowIdx + 1; }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nextRow = rowIdx - 1; }
    else if (e.key === 'ArrowRight' && e.target.selectionStart === e.target.value.length) { nextCol = colIdx + 1; }
    else if (e.key === 'ArrowLeft' && e.target.selectionStart === 0) { nextCol = colIdx - 1; }
    else return;

    if (nextRow < 0 || nextRow >= alunos.length || nextCol < 0 || nextCol >= cols) return;
    const target = inputs[nextRow * cols + nextCol];
    if (target) target.focus();
  }

  // Paste from Excel
  function handlePaste(e, startRow, startCol) {
    const text = e.clipboardData?.getData('text/plain');
    if (!text || !text.includes('\t') && !text.includes('\n')) return;
    e.preventDefault();
    const linhas = text.trim().split('\n');
    linhas.forEach((linha, ri) => {
      const celulas = linha.split('\t');
      celulas.forEach((cel, ci) => {
        const r = startRow + ri;
        const c = startCol + ci;
        if (r >= alunos.length || c >= avalBim.length) return;
        const v = lerNota(cel.trim());
        if (v !== undefined) {
          editarNota(alunos[r].matricula_id, avalBim[c].id, v);
        }
      });
    });
  }

  return (
    <table className="grade" ref={tabelaRef}>
      <thead>
        {/* Linha de blocos */}
        <tr>
          <th className="col-aluno" rowSpan={2}>Aluno</th>
          {blocos.map((bl) => {
            const avs = porBloco[bl] || [];
            if (!avs.length) return null;
            return (
              <th
                key={bl}
                className={`bloco-${bl}`}
                colSpan={avs.length}
                style={{ cursor: 'pointer' }}
                onClick={() => onClickPacote(bl)}
              >
                {BLOCOS[bl]?.nome || bl}
              </th>
            );
          })}
          <th className="resultado" colSpan={8}>Resultados</th>
        </tr>
        {/* Linha de avaliações */}
        <tr>
          {blocos.map((bl) =>
            (porBloco[bl] || []).map((av) => (
              <th
                key={av.id}
                className={`bloco-${bl}`}
                style={{ cursor: 'pointer', fontSize: '0.68rem' }}
                onClick={() => onClickAval(av)}
                title={`${av.nome || av.pacote} — clique para editar`}
              >
                {av.pacote || av.nome}
              </th>
            ))
          )}
          {['P.Bim', 'Cont.', 'Rec.', 'Calc.', 'Acr.', 'Cons.', 'Bôn.', 'Final'].map((c) => (
            <th key={c} className="resultado" style={{ fontSize: '0.68rem' }}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {alunos.map((al, rowIdx) => (
          <LinhaAluno
            key={al.matricula_id}
            al={al}
            rowIdx={rowIdx}
            avalBim={avalBim}
            bimestre={bimestre}
            medias={medias}
            edits={edits}
            periodoAberto={periodoAberto}
            notaAtual={notaAtual}
            editarNota={editarNota}
            navegar={navegar}
            handlePaste={handlePaste}
            onClickAjuste={onClickAjuste}
            onClickDetalhe={onClickDetalhe}
          />
        ))}
      </tbody>
    </table>
  );
}

// ============================================================
// Linha do aluno (memoizada)
// ============================================================

const LinhaAluno = memo(function LinhaAluno({ al, rowIdx, avalBim, bimestre, medias, edits, periodoAberto, notaAtual, editarNota, navegar, handlePaste, onClickAjuste, onClickDetalhe }) {
  const m = medias[al.matricula_id]?.[bimestre] || {};

  return (
    <tr>
      <td className="col-aluno">
        <span className="numero">{al.numero}</span>
        <span
          style={{ cursor: 'pointer' }}
          onClick={() => onClickDetalhe(al)}
          title="Ver detalhes"
        >
          {al.nome}
        </span>
      </td>
      {avalBim.map((av, colIdx) => {
        const k = `${al.matricula_id}_${av.id}`;
        const val = notaAtual(al.matricula_id, av.id);
        const alterado = edits[k] !== undefined;
        return (
          <td key={av.id}>
            <input
              className={`nota${alterado ? ' alterado' : ''}`}
              type="text"
              inputMode="decimal"
              value={val != null ? num(val) : ''}
              disabled={!periodoAberto}
              onChange={(e) => {
                const v = lerNota(e.target.value);
                if (v !== undefined) editarNota(al.matricula_id, av.id, v);
              }}
              onKeyDown={(e) => navegar(e, rowIdx, colIdx)}
              onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
            />
          </td>
        );
      })}
      {/* Resultados */}
      <td className={`resultado ${corMedia(m.prova_bimestral)}`}>{media(m.prova_bimestral)}</td>
      <td className={`resultado ${corMedia(m.continuas)}`}>{media(m.continuas)}</td>
      <td className={`resultado ${corMedia(m.recuperacao)}`}>{media(m.recuperacao)}</td>
      <td className={`resultado ${corMedia(m.calculada)}`}>{media(m.calculada)}</td>
      <td className="resultado">{media(m.acrescimo)}</td>
      <td className="resultado" style={{ cursor: 'pointer' }} onClick={() => onClickAjuste(al)}>{media(m.conselho)}</td>
      <td className="resultado">{media(m.bonus)}</td>
      <td className={`resultado ${corMedia(m.final)}`} style={{ fontWeight: 700 }}>{media(m.final)}</td>
    </tr>
  );
});

// ============================================================
// Avisos de blocos (pesos não somam 100%)
// ============================================================

function AvisosBlocos({ porBloco, dados, bimestre }) {
  const pacotes = dados.pacotes || [];
  const avisos = [];

  ['B', 'C', 'R'].forEach((bl) => {
    const avs = porBloco[bl] || [];
    if (!avs.length) return;
    const pacs = pacotes.filter((p) => p.bloco === bl && p.bimestre === bimestre);
    const total = pacs.reduce((s, p) => s + (p.peso || 0), 0);
    if (pacs.length && Math.abs(total - 1) > 0.001) {
      avisos.push(`${BLOCOS[bl]?.nome}: pesos somam ${pct(total)} (devem somar 100%)`);
    }
  });

  if (!avisos.length) return null;
  return (
    <div>
      {avisos.map((a, i) => (
        <div key={i} className="aviso aviso-warn">⚠️ {a}</div>
      ))}
    </div>
  );
}

// ============================================================
// Modal: Pacotes
// ============================================================

function ModalPacotes({ dados, diarioId, config, fechar, recarregar }) {
  const toast = useToast();
  const pacotes = (dados.pacotes || []).filter((p) => p.bloco === config.bloco && p.bimestre === config.bimestre);
  const [vals, setVals] = useState(() => {
    const o = {};
    pacotes.forEach((p) => { o[p.id || p.pacote] = p.peso || 0; });
    return o;
  });
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const arr = Object.entries(vals).map(([k, peso]) => ({ pacote: k, peso }));
    setSalvando(true);
    try {
      await rpc('salvar_pacotes', { p_diario_id: diarioId, p_bimestre: config.bimestre, p_bloco: config.bloco, p_pacotes: arr });
      toast.ok('Pesos salvos.');
      fechar();
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={`Pesos — ${BLOCOS[config.bloco]?.nome}`} fechar={fechar}>
      <p style={{ fontSize: '0.8rem', color: 'var(--texto-claro)', marginBottom: '1rem' }}>
        Defina o peso de cada pacote. Devem somar 100%.
      </p>
      {pacotes.map((p) => (
        <div key={p.id || p.pacote} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <span style={{ flex: 1, fontSize: '0.85rem' }}>{p.pacote || p.nome}</span>
          <input
            type="number"
            min="0"
            max="100"
            step="5"
            value={Math.round((vals[p.id || p.pacote] || 0) * 100)}
            onChange={(e) => setVals((prev) => ({ ...prev, [p.id || p.pacote]: Number(e.target.value) / 100 }))}
            style={{ width: '70px', textAlign: 'center' }}
          />
          <span style={{ fontSize: '0.8rem' }}>%</span>
        </div>
      ))}
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal: Avaliação
// ============================================================

function ModalAvaliacao({ dados, diarioId, config, fechar, recarregar }) {
  const toast = useToast();
  const isEdit = !!config.id;
  const [nome, setNome] = useState(config.nome || '');
  const [bloco, setBloco] = useState(config.bloco || 'C');
  const [pacote, setPacote] = useState(config.pacote || '');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!nome.trim()) { toast.erro('Nome obrigatório.'); return; }
    setSalvando(true);
    try {
      await rpc('salvar_avaliacao', {
        p_avaliacao: {
          id: config.id || null,
          diario_id: diarioId,
          bimestre: config.bimestre,
          nome: nome.trim(),
          bloco,
          pacote: pacote || nome.trim(),
        },
      });
      toast.ok(isEdit ? 'Avaliação atualizada.' : 'Avaliação criada.');
      fechar();
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={isEdit ? 'Editar avaliação' : 'Nova avaliação'} fechar={fechar}>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Nome</label>
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Prova 1" />
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Bloco</label>
        <select value={bloco} onChange={(e) => setBloco(e.target.value)}>
          <option value="B">Prova Bimestral</option>
          <option value="C">Contínuas</option>
          <option value="R">Recuperação</option>
        </select>
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Código do pacote</label>
        <input value={pacote} onChange={(e) => setPacote(e.target.value)} placeholder="Ex: B1, C1" />
      </div>
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal: Ajuste (conselho / bônus)
// ============================================================

function ModalAjuste({ aluno, diarioId, bimestre, medias, fechar, recarregar }) {
  const toast = useToast();
  const m = medias[aluno.matricula_id]?.[bimestre] || {};
  const [conselho, setConselho] = useState(m.conselho ?? '');
  const [bonus, setBonus] = useState(m.bonus ?? '');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      await rpc('salvar_ajuste', {
        p_ajuste: {
          diario_id: diarioId,
          matricula_id: aluno.matricula_id,
          bimestre,
          conselho: conselho === '' ? null : Number(conselho),
          bonus: bonus === '' ? null : Number(bonus),
        },
      });
      toast.ok('Ajuste salvo.');
      fechar();
      recarregar();
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={`Ajuste — ${aluno.nome}`} fechar={fechar}>
      <p style={{ fontSize: '0.8rem', color: 'var(--texto-claro)', marginBottom: '1rem' }}>
        Nota calculada: <strong>{media(m.calculada)}</strong>
      </p>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Conselho (nota do conselho de classe)</label>
        <input type="number" min="0" max="100" step="0.1" value={conselho} onChange={(e) => setConselho(e.target.value)} />
      </div>
      <div className="form-grupo" style={{ marginBottom: '0.75rem' }}>
        <label>Bônus (pontos extras)</label>
        <input type="number" min="0" max="100" step="0.1" value={bonus} onChange={(e) => setBonus(e.target.value)} />
      </div>
      <div className="modal-rodape">
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal: Detalhe do aluno
// ============================================================

function ModalDetalhe({ aluno, diarioId, bimestre, dados, fechar }) {
  const notas = dados.notas || {};
  const avaliacoes = (dados.avaliacoes || []).filter((a) => a.bimestre === bimestre);
  const medias = dados.medias?.[aluno.matricula_id]?.[bimestre] || {};

  return (
    <Modal aberto titulo={aluno.nome} fechar={fechar} largo>
      <h4 style={{ fontSize: '0.85rem', color: 'var(--primaria)', marginBottom: '0.5rem' }}>Notas do {bimestre}º bimestre</h4>
      <table className="tabela" style={{ marginBottom: '1rem' }}>
        <thead>
          <tr>
            <th>Avaliação</th>
            <th>Bloco</th>
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>
          {avaliacoes.map((av) => {
            const k = `${aluno.matricula_id}_${av.id}`;
            return (
              <tr key={av.id}>
                <td>{av.nome || av.pacote}</td>
                <td>{av.bloco}</td>
                <td>{media(notas[k]?.valor)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h4 style={{ fontSize: '0.85rem', color: 'var(--primaria)', marginBottom: '0.5rem' }}>Resultados</h4>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', fontSize: '0.8rem' }}>
        {[
          ['Prova bim.', medias.prova_bimestral],
          ['Contínuas', medias.continuas],
          ['Recuperação', medias.recuperacao],
          ['Calculada', medias.calculada],
          ['Acréscimo', medias.acrescimo],
          ['Conselho', medias.conselho],
          ['Bônus', medias.bonus],
          ['Final', medias.final],
        ].map(([label, val]) => (
          <div key={label} style={{ padding: '0.5rem', background: 'var(--fundo)', borderRadius: 'var(--radius)', textAlign: 'center' }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--texto-claro)' }}>{label}</div>
            <div className={corMedia(val)} style={{ fontWeight: 600 }}>{media(val)}</div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

// ============================================================
// Anual — resumo
// ============================================================

function Anual({ dados }) {
  const alunos = dados.alunos || [];
  const medias = dados.medias || {};

  return (
    <div className="grade-wrap">
      <table className="grade">
        <thead>
          <tr>
            <th className="col-aluno">Aluno</th>
            {[1, 2, 3, 4].map((b) => (
              <th key={b} className="resultado">{b}º Bim</th>
            ))}
            <th className="resultado" style={{ fontWeight: 700 }}>Média Anual</th>
          </tr>
        </thead>
        <tbody>
          {alunos.map((al) => {
            const ms = medias[al.matricula_id] || {};
            const finals = [1, 2, 3, 4].map((b) => ms[b]?.final);
            const validas = finals.filter((v) => v != null);
            const anual = validas.length ? validas.reduce((a, b) => a + b, 0) / validas.length : null;
            return (
              <tr key={al.matricula_id}>
                <td className="col-aluno">
                  <span className="numero">{al.numero}</span>{al.nome}
                </td>
                {finals.map((f, i) => (
                  <td key={i} className={`resultado ${corMedia(f)}`}>{media(f)}</td>
                ))}
                <td className={`resultado ${corMedia(anual)}`} style={{ fontWeight: 700 }}>{media(anual)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
