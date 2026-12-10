import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rpc } from '../lib/supabase';
import { definirGuarda } from '../util';
import { Modal, useToast, Carregando } from '../ui';
import './diario.css';

// ============================================================
// Diário — lançamento de notas (padrão da v0.1 + layout das planilhas 2026)
// Rotas: #/diario/<id>/<1-4>  ·  #/diario/<id>/anual
// ============================================================

const BLOCOS = {
  B: { nome: 'Prova Bimestral', titulo: 'Avaliações bimestrais', codigos: ['B1', 'B2', 'B3', 'B4'] },
  C: { nome: 'Contínuas', titulo: 'Avaliações contínuas', codigos: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'] },
  R: { nome: 'Recuperação', titulo: 'Recuperação', codigos: ['R1', 'R2', 'R3', 'R4'] },
};
const ABAS = [['1', '1º bim'], ['2', '2º bim'], ['3', '3º bim'], ['4', '4º bim'], ['anual', 'Média anual']];
const ACRESCIMOS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const SITUACAO = { transferido: 'Transferido', desistente: 'Desistente', trancado: 'Trancado' };

// ---------- formatação ----------
const f1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fN = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const media = (v) => (v === null || v === undefined || v === '' ? '' : f1.format(Number(v)));
const num = (v) => (v === null || v === undefined || v === '' ? '' : fN.format(Number(v)));
const pctTxt = (v) => fN.format(Number(v || 0)) + '%';
const pesoTxt = (v) => fN.format(Number(v || 0) * 100) + '%';
const lerNum = (t) => Number(String(t ?? '').trim().replace(',', '.'));
const dataCurta = (iso) => { if (!iso) return ''; const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };
const dataLonga = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : '');
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const corMedia = (v) => (v === null || v === undefined ? '' : Number(v) < 50 ? 'abaixo' : 'ok');
const ativo = (al) => al.situacao === 'ativo';
const nomeTurma = (d) => (d.turmas_na_serie > 1 ? ` – Turma ${String(d.turma).replace(/^T/i, '')}` : '');

/** Texto digitado → nota: número 0–100, "-" (não avaliado) ou vazio. */
function lerNota(txt) {
  const t = String(txt ?? '').trim();
  if (t === '') return { valor: null, na: false, ok: true };
  if (t === '-') return { valor: null, na: true, ok: true };
  const n = lerNum(t);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false };
  return { valor: Math.round(n * 100) / 100, na: false, ok: true };
}
const mostrarNota = (n) => (!n ? '' : n.na ? '-' : num(n.valor));

async function chamar(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Não foi possível concluir a operação');
  return r;
}

export default function Diario({ diarioId, bimestreInicial }) {
  const id = Number(diarioId);
  const aba = bimestreInicial === 'anual' ? 'anual' : String([1, 2, 3, 4].includes(Number(bimestreInicial)) ? Number(bimestreInicial) : 1);
  if (!id) return <div className="vazio">Selecione um diário.</div>;
  return (
    <div className="dia">
      {aba === 'anual'
        ? <Anual key={id} diarioId={id} />
        : <Bimestre key={`${id}-${aba}`} diarioId={id} bimestre={Number(aba)} />}
    </div>
  );
}

// ============================================================
// Cabeçalho
// ============================================================
function Cabecalho({ d, aba, diarioId, sujo }) {
  return (
    <div className="dia-cab">
      <div>
        <a className="dia-voltar" href={`#/turma/${diarioId}`}>← Voltar à turma</a>
        <h1>{d.materia} <span className="sub">· {d.serie}{nomeTurma(d)} · {d.ano}</span></h1>
        <div className="dia-meta">
          {d.area} · Professor(es): {d.professores?.length ? d.professores.join(', ') : '—'} ·
          Pesos: Prova bimestral {pesoTxt(d.peso_bimestral)} / Contínuas {pesoTxt(d.peso_continuas)}
        </div>
      </div>
      <nav className="dia-abas">
        {ABAS.map(([k, t]) => (
          <a key={k} className={aba === k ? 'ativa' : ''} href={`#/diario/${diarioId}/${k}`}
             >{t}</a>
        ))}
      </nav>
    </div>
  );
}

// ============================================================
// Bimestre
// ============================================================
function Bimestre({ diarioId, bimestre }) {
  const toast = useToast();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [edicoes, setEdicoes] = useState({});        // {matricula: {avaliacao: texto}}
  const [conflitos, setConflitos] = useState({});    // {`${av}|${mat}`: info}
  const [salvando, setSalvando] = useState(false);
  const [modal, setModal] = useState(null);
  const pacRef = useRef(null);

  const carregar = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([
        chamar('diario_carregar', { p_diario_id: diarioId, p_bimestre: bimestre }),
        chamar('diario_situacao', { p_diario_id: diarioId, p_bimestre: bimestre }),
      ]);
      d.situacao = s;
      d.permissoes.conselho = s.pode_conselho;
      setDados(d); setErro(null);
      return d;
    } catch (e) { setErro(e.message); return null; }
  }, [diarioId, bimestre]);
  useEffect(() => { carregar(); }, [carregar]);

  const qtdEdicoes = useMemo(() => Object.values(edicoes).reduce((s, l) => s + Object.keys(l).length, 0), [edicoes]);

  useEffect(() => {
    const f = (e) => { if (qtdEdicoes) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [qtdEdicoes]);

  const est = useMemo(() => {
    if (!dados) return null;
    const notas = {};
    dados.notas.forEach(([av, mat, valor, na]) => { (notas[mat] ||= {})[av] = { valor, na }; });
    const medias = Object.fromEntries(dados.medias.map((m) => [m.matricula_id, m]));
    const ajustes = {};
    dados.ajustes.forEach((a) => { (ajustes[a.matricula_id] ||= {})[a.tipo] = a; });
    const pac = Object.fromEntries(dados.pacotes.map((p) => [p.codigo, p]));
    const soma = { B: 0, C: 0, R: 0 };
    dados.pacotes.forEach((p) => { soma[p.bloco] += Number(p.percentual); });
    const d = dados.diario;
    const peso = { B: Number(d.peso_bimestral), C: Number(d.peso_continuas), R: 1 };
    const liberado = Object.fromEntries(['B', 'C', 'R'].map((b) => [b, Math.abs(soma[b] - 100) < 0.01 && peso[b] > 0]));
    const blocos = ['B', 'C', 'R'].filter((b) => peso[b] > 0 || dados.avaliacoes.some((a) => a.bloco === b));
    const colunas = blocos.flatMap((b) => dados.avaliacoes.filter((a) => a.bloco === b));
    return { notas, medias, ajustes, pac, soma, peso, liberado, blocos, colunas };
  }, [dados]);

  const editar = useCallback((mat, av, texto) => {
    setEdicoes((ed) => {
      const linha = { ...(ed[mat] || {}) };
      const orig = mostrarNota(est?.notas[mat]?.[av]);
      if (texto === orig) delete linha[av]; else linha[av] = texto;
      const novo = { ...ed };
      if (Object.keys(linha).length) novo[mat] = linha; else delete novo[mat];
      return novo;
    });
  }, [est]);

  const salvar = useCallback(async () => {
    if (!qtdEdicoes || salvando || !est) return;
    const itens = [], invalidas = [];
    Object.entries(edicoes).forEach(([mat, linha]) => Object.entries(linha).forEach(([av, texto]) => {
      const n = lerNota(texto);
      if (!n.ok) { invalidas.push(texto); return; }
      const k = `${av}|${mat}`;
      const ant = conflitos[k]
        ? { valor: conflitos[k].valor_atual, na: conflitos[k].nao_avaliado_atual }
        : (est.notas[mat]?.[av] || { valor: null, na: false });
      itens.push({ avaliacao_id: Number(av), matricula_id: Number(mat), valor: n.valor, nao_avaliado: n.na,
                   anterior_valor: ant.valor, anterior_nao_avaliado: !!ant.na });
    }));
    if (invalidas.length) { toast.erro(`Corrija as notas inválidas (use 0 a 100 ou "-"): ${invalidas.slice(0, 5).join(', ')}`); return; }
    setSalvando(true);
    try {
      const r = await chamar('diario_salvar_notas', { p_diario_id: diarioId, p_bimestre: bimestre, p_itens: itens });
      const novosConf = {};
      r.conflitos.forEach((c) => { novosConf[`${c.avaliacao_id}|${c.matricula_id}`] = c; });
      const comErro = new Set(r.erros.map((e) => `${e.item.avaliacao_id}|${e.item.matricula_id}`));
      const manter = {};
      Object.entries(edicoes).forEach(([mat, linha]) => Object.entries(linha).forEach(([av, t]) => {
        const k = `${av}|${mat}`;
        if (novosConf[k] || comErro.has(k)) (manter[mat] ||= {})[av] = t;
      }));
      await carregar();
      setEdicoes(manter);
      setConflitos(novosConf);
      if (r.salvos) toast.ok(`${r.salvos} nota(s) salva(s).`);
      if (r.conflitos.length) toast.erro(`${r.conflitos.length} nota(s) foram alteradas por outra pessoa enquanto você editava. Confira as células em laranja e salve de novo para manter a sua.`);
      if (r.erros.length) toast.erro([...new Set(r.erros.map((e) => e.erro))].join(' · '));
    } catch (e) {
      toast.erro(e.message);
    } finally {
      setSalvando(false);
    }
  }, [qtdEdicoes, salvando, est, edicoes, conflitos, diarioId, bimestre, carregar, toast]);

  // Guarda de saída: menu, links e botão Voltar perguntam antes de descartar
  useEffect(() => {
    definirGuarda(qtdEdicoes > 0, salvar);
    return () => definirGuarda(false, null);
  }, [qtdEdicoes, salvar]);

  useEffect(() => {
    const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); salvar(); } };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [salvar]);

  const salvarAjuste = useCallback(async (mat, tipo, valor, justificativa) => {
    await chamar('diario_salvar_ajuste', { p_diario_id: diarioId, p_bimestre: bimestre, p_matricula_id: Number(mat),
                                           p_tipo: tipo, p_valor: valor, p_justificativa: justificativa || null });
    await carregar();
  }, [diarioId, bimestre, carregar]);

  const recarregarTudo = useCallback(async () => { setEdicoes({}); setConflitos({}); await carregar(); }, [carregar]);

  if (erro && !dados) {
    return (
      <div className="erro-box">
        {erro} <button className="btn btn-secundario btn-pequeno" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  }
  if (!dados) return <Carregando msg="Carregando diário..." />;

  const d = dados.diario;
  const per = dados.periodo;
  const pode = dados.permissoes;
  const irParaPacotes = () => pacRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <>
      <Cabecalho d={d} aba={String(bimestre)} diarioId={diarioId} sujo={qtdEdicoes > 0} />

      <FaixaEntrega s={dados.situacao} bimestre={bimestre} />

      {!per.aberto && (
        <div className="dia-faixa info">
          <b>{bimestre}º bimestre fechado.</b>{' '}
          {pode.editar
            ? 'Como coordenação de série, você ainda pode corrigir — cada alteração fica no histórico e gera alerta.'
            : 'Somente visualização: com o bimestre fechado, só a coordenação de série corrige notas.'}
        </div>
      )}
      {per.aberto && per.prazo && <div className="dia-faixa leve">Prazo de lançamento: {dataLonga(per.prazo)}</div>}

      <div className="dia-acoes">
        {pode.editar && <button className="btn btn-secundario" onClick={() => setModal({ tipo: 'avaliacao', av: null })}>+ Nova avaliação</button>}
        <button className="btn btn-secundario" onClick={irParaPacotes}>Pacotes e percentuais</button>
        <button className="btn btn-secundario" onClick={() => exportarCsv(dados, est, bimestre)}>Exportar CSV</button>
        {dados.situacao.pode_entregar && (
          <button className="btn btn-primario" disabled={qtdEdicoes > 0} title={qtdEdicoes > 0 ? 'Salve as notas antes de entregar' : 'Entregar este bimestre'}
                  onClick={() => setModal({ tipo: 'entregar' })}>Entregar para a coordenação</button>
        )}
        {dados.situacao.pode_devolver && <button className="btn btn-secundario" onClick={() => setModal({ tipo: 'devolver' })}>Devolver ao professor</button>}
        <span className="espaco" />
        {qtdEdicoes > 0 && <span className="dia-pendentes">{qtdEdicoes} alteração(ões) não salva(s)</span>}
        {qtdEdicoes > 0 && (
          <button className="btn btn-secundario" onClick={() => { if (window.confirm('Descartar alterações não salvas?')) { setEdicoes({}); setConflitos({}); } }}>Descartar</button>
        )}
        {pode.editar && (
          <button className="btn btn-primario" disabled={!qtdEdicoes || salvando} onClick={salvar}>
            {salvando ? 'Salvando…' : 'Salvar (Ctrl+S)'}
          </button>
        )}
      </div>

      <AvisosBlocos est={est} abrir={irParaPacotes} />

      <Grade dados={dados} est={est} edicoes={edicoes} conflitos={conflitos} editar={editar} pode={pode} sujo={qtdEdicoes > 0}
             abrirAv={(av, bloco) => pode.editar && setModal({ tipo: 'avaliacao', av, bloco })}
             abrirAjuste={(mat, tipo) => setModal({ tipo: 'ajuste', mat, campo: tipo })}
             abrirDetalhe={(mat) => setModal({ tipo: 'detalhe', mat })}
             salvarAcrescimo={async (mat, v) => { try { await salvarAjuste(mat, 'acrescimo', v); } catch (e) { toast.erro(e.message); } }} />

      <Legenda />

      <div ref={pacRef}>
        <PainelPacotes key={`${diarioId}-${bimestre}`} dados={dados} est={est} diarioId={diarioId} bimestre={bimestre}
                       podeEditar={pode.editar} aoSalvar={recarregarTudo} />
      </div>

      {modal?.tipo === 'avaliacao' && (
        <ModalAvaliacao dados={dados} est={est} av={modal.av} blocoInicial={modal.bloco} diarioId={diarioId} bimestre={bimestre}
                        fechar={() => setModal(null)} aoSalvar={recarregarTudo} />
      )}
      {modal?.tipo === 'ajuste' && (
        <ModalAjuste dados={dados} est={est} mat={modal.mat} campo={modal.campo}
                     fechar={() => setModal(null)} salvarAjuste={salvarAjuste} />
      )}
      {modal?.tipo === 'entregar' && (
        <ModalEntregar diarioId={diarioId} bimestre={bimestre} fechar={() => setModal(null)} aoSalvar={recarregarTudo} />
      )}
      {modal?.tipo === 'devolver' && (
        <ModalDevolver diarioId={diarioId} bimestre={bimestre} fechar={() => setModal(null)} aoSalvar={recarregarTudo} />
      )}
      {modal?.tipo === 'detalhe' && (
        <ModalDetalhe dados={dados} est={est} mat={modal.mat} diarioId={diarioId} bimestre={bimestre} fechar={() => setModal(null)} />
      )}
    </>
  );
}

function FaixaEntrega({ s, bimestre }) {
  const u = s.ultima;
  return (
    <>
      {s.digitacao_fechada && <div className="dia-faixa alerta">A digitação de notas está <b>fechada</b> para você pela administração.</div>}
      {s.entregue && (
        <div className="dia-faixa info">
          <span><b>{bimestre}º bimestre entregue</b> por {u?.por || '—'} em {dataHora(u?.em)}{u?.pendencias ? ` (com ${u.pendencias} pendência(s))` : ''}.
          {s.professor && ' Para corrigir notas, peça a devolução à coordenação. O conselho continua liberado enquanto o período estiver aberto.'}</span>
        </div>
      )}
      {!s.entregue && u?.acao === 'devolvida' && (
        <div className="dia-faixa alerta">Diário <b>devolvido</b> por {u.por || '—'} em {dataHora(u.em)}{u.motivo ? `: “${u.motivo}”` : ''}.</div>
      )}
    </>
  );
}

function ModalEntregar({ diarioId, bimestre, fechar, aoSalvar }) {
  const toast = useToast();
  const [p, setP] = useState(null);
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    let vivo = true;
    chamar('diario_pendencias', { p_diario_id: diarioId, p_bimestre: bimestre })
      .then((r) => { if (vivo) setP(r); }).catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [diarioId, bimestre]);
  const tem = p && (p.geral.length > 0 || p.alunos.length > 0);
  const entregar = async () => {
    setSalvando(true);
    try { await chamar('diario_entregar', { p_diario_id: diarioId, p_bimestre: bimestre }); toast.ok('Bimestre entregue para a coordenação.'); fechar(); aoSalvar(); }
    catch (e) { toast.erro(e.message); setSalvando(false); }
  };
  return (
    <Modal aberto largo fechar={fechar} titulo={`Entregar o ${bimestre}º bimestre`}>
      {erro ? <div className="erro-box">{erro}</div> : !p ? <Carregando msg="Conferindo o diário..." /> : (
        <>
          {tem && (
            <div className="dia-faixa alerta"><span><b>Atenção:</b> há pendências. Você pode entregar mesmo assim.</span></div>
          )}
          {p.geral.map((t) => <p key={t}>• {t}</p>)}
          {p.alunos.length > 0 && (
            <div className="dia-pendencias">
              <table className="dia-historico">
                <thead><tr><th>Nº</th><th>Estudante</th><th>Falta</th></tr></thead>
                <tbody>{p.alunos.map((a, i) => <tr key={i}><td>{a.numero ?? ''}</td><td>{a.aluno}</td><td className="extra">{a.oque}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {!tem && <p>Nenhuma pendência encontrada.</p>}
          <p className="ajuda">Depois de entregar, notas, avaliações, pacotes e arredondamento ficam fechados para o professor. O conselho continua liberado enquanto o período estiver aberto.</p>
        </>
      )}
      <div className="dia-modal-rodape">
        <span className="espaco" />
        <button className="btn btn-secundario" onClick={fechar}>Voltar</button>
        <button className="btn btn-primario" disabled={!p || salvando} onClick={entregar}>{tem ? 'Entregar mesmo assim' : 'Entregar'}</button>
      </div>
    </Modal>
  );
}

function ModalDevolver({ diarioId, bimestre, fechar, aoSalvar }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const devolver = async () => {
    try { await chamar('diario_devolver', { p_diario_id: diarioId, p_bimestre: bimestre, p_motivo: motivo }); toast.ok('Diário devolvido ao professor.'); fechar(); aoSalvar(); }
    catch (e) { toast.erro(e.message); }
  };
  return (
    <Modal aberto fechar={fechar} titulo={`Devolver o ${bimestre}º bimestre`}>
      <div className="dia-form"><label>Motivo (opcional, o professor vê)<textarea autoFocus rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label></div>
      <div className="dia-modal-rodape">
        <span className="espaco" />
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={devolver}>Devolver</button>
      </div>
    </Modal>
  );
}

function AvisosBlocos({ est, abrir }) {
  const problemas = ['B', 'C', 'R'].filter((b) => (est.peso[b] > 0 && b !== 'R' && !est.liberado[b])
    || (b === 'R' && est.soma.R > 0 && !est.liberado.R)
    || (b === 'R' && est.colunas.some((a) => a.bloco === 'R') && !est.liberado.R));
  if (!problemas.length) return null;
  return (
    <div className="dia-faixa alerta">
      <span>
        {problemas.map((b) => `${BLOCOS[b].nome}: pacotes somam ${pctTxt(est.soma[b])} (precisa 100%)`).join(' · ')}.
        {' '}O lançamento nesses blocos fica bloqueado até ajustar.
      </span>
      <button className="btn btn-secundario btn-pequeno" onClick={abrir}>Ajustar pacotes</button>
    </div>
  );
}

// ============================================================
// Grade (planilha)
// ============================================================
function Grade({ dados, est, edicoes, conflitos, editar, pode, sujo, abrirAv, abrirAjuste, abrirDetalhe, salvarAcrescimo }) {
  const ref = useRef(null);
  const { colunas } = est;
  const alunos = dados.alunos;

  const focar = (l, c) => {
    const el = ref.current?.querySelector(`[data-l="${l}"][data-c="${c}"]`);
    if (el && !el.disabled) { el.focus(); el.select?.(); }
  };
  const aoTeclar = (e, l, c) => {
    const k = e.key;
    const alvo = e.target;
    const fim = alvo.selectionStart === alvo.value.length;
    const inicio = alvo.selectionEnd === 0;
    const tudo = alvo.selectionStart === 0 && alvo.selectionEnd === alvo.value.length;
    if (k === 'Enter' || k === 'ArrowDown') { e.preventDefault(); focar(l + 1, c); }
    else if (k === 'ArrowUp') { e.preventDefault(); focar(l - 1, c); }
    else if (k === 'ArrowRight' && (fim || tudo)) { e.preventDefault(); focar(l, c + 1); }
    else if (k === 'ArrowLeft' && (inicio || tudo)) { e.preventDefault(); focar(l, c - 1); }
  };
  const aoColar = (e, l, c) => {
    const txt = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(txt.trim())) return;
    e.preventDefault();
    txt.replace(/\r/g, '').split('\n').filter((x, i, a) => x !== '' || i < a.length - 1).forEach((linha, i) => {
      linha.split('\t').forEach((v, j) => {
        const al = alunos[l + i], av = colunas[c + j];
        if (al && av && ativo(al) && est.liberado[av.bloco]) editar(String(al.matricula_id), String(av.id), v.trim());
      });
    });
  };

  const grupos = est.blocos.map((b) => ({ b, avs: colunas.filter((a) => a.bloco === b) }));
  const extra = pode.editar ? 1 : 0;

  // a 2ª linha do cabeçalho fica fixa logo abaixo da 1ª (a altura da 1ª varia com o texto dos blocos)
  useLayoutEffect(() => {
    const l1 = ref.current?.querySelector('tr.l1');
    if (!l1) return;
    const h = l1.getBoundingClientRect().height;
    ref.current.querySelectorAll('tr.l2 th').forEach((th) => { th.style.top = `${h}px`; });
    const nome = ref.current.querySelector('th.c-nome');
    if (nome) ref.current.querySelectorAll('.c-sit').forEach((c) => { c.style.left = `${nome.getBoundingClientRect().right - ref.current.getBoundingClientRect().left - ref.current.clientLeft}px`; });
  });

  return (
    <div className="dia-grade-wrap" ref={ref}>
      <table className="dia-grade">
        <thead>
          <tr className="l1">
            <th className="fixa c-num" rowSpan={2}>Nº</th>
            <th className="fixa c-nome" rowSpan={2}>Estudante <small>({alunos.filter(ativo).length})</small></th>
            <th className="fixa c-sit" rowSpan={2}>Situação</th>
            <th colSpan={7} className="grupo g-res">Resultado {sujo && <small className="desatualizado">· salve para atualizar</small>}</th>
            {grupos.map(({ b, avs }) => (
              <th key={b} colSpan={Math.max(avs.length, 1) + extra} className={`grupo g-${b}`}>
                {BLOCOS[b].titulo} {b !== 'R' && <small>({pesoTxt(est.peso[b])})</small>}
              </th>
            ))}
          </tr>
          <tr className="l2">
            <th className="res final">Média final</th>
            <th className="res">Prova bim.</th>
            <th className="res">Contínuas</th>
            <th className="res">Recup.</th>
            <th className="res" title="Arredondamento: acréscimo do professor (0,1 a 0,9)">Arredond.</th>
            <th className="res" title="Nota do conselho de classe — vira a média final do bimestre">Conselho</th>
            <th className="res" title="Bônus da coordenação (até 10 pontos), a pedido do professor">Bônus</th>
            {grupos.map(({ b, avs }) => [
              ...(avs.length === 0 ? [<th key={`${b}-vazio`} className={`av vazio-col g-${b}`}><small>sem avaliações</small></th>] : []),
              ...avs.map((a) => {
                const p = est.pac[a.pacote];
                return (
                  <th key={a.id} className={`av g-${b} ${pode.editar ? 'clicavel' : ''}`} onClick={() => abrirAv(a, b)}
                      title={`${a.nome}\nPacote ${a.pacote}${p?.descricao ? ' – ' + p.descricao : ''}${p ? ` (${pctTxt(p.percentual)})` : ''}\nPeso ${a.peso}${Number(a.peso) === 0 ? ' (não conta na média)' : ''}${a.data ? '\nData ' + dataLonga(a.data) : ''}${pode.editar ? '\n\nClique para editar' : ''}`}>
                    <div className="av-nome"><span>{a.nome}</span></div>
                    <div className="av-linha av-data">{a.data ? dataCurta(a.data) : '—'}</div>
                    <div className="av-linha"><span className={`chip chip-${b}`}>{a.pacote}</span></div>
                    <div className={`av-linha av-peso ${Number(a.peso) === 0 ? 'zero' : ''}`}>p{a.peso}</div>
                  </th>
                );
              }),
              ...(extra ? [<th key={`${b}-mais`} className={`av mais-col g-${b} clicavel`} onClick={() => abrirAv(null, b)} title={`Nova avaliação em ${BLOCOS[b].nome}`}>+</th>] : []),
            ])}
          </tr>
        </thead>
        <tbody>
          {alunos.map((al, l) => (
            <Linha key={al.matricula_id} l={l} al={al} grupos={grupos} extra={extra} notas={est.notas[al.matricula_id]}
                   ed={edicoes[al.matricula_id]} conflitos={conflitos} m={est.medias[al.matricula_id]} aj={est.ajustes[al.matricula_id]}
                   liberado={est.liberado} pode={pode} colunas={colunas}
                   editar={editar} aoTeclar={aoTeclar} aoColar={aoColar}
                   abrirAjuste={abrirAjuste} abrirDetalhe={abrirDetalhe} salvarAcrescimo={salvarAcrescimo} />
          ))}
          {!alunos.length && <tr><td colSpan={99} className="vazio">Nenhum aluno nesta turma.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const ORIGEM = { recuperacao: ['R', 'Recuperação aplicada (a média ficou abaixo de 50)'], conselho: ['C', 'Nota do conselho de classe'] };

function situacaoAluno(al, m) {
  if (!ativo(al)) return ['cinza', SITUACAO[al.situacao] || al.situacao];
  if (m?.media_final === null || m?.media_final === undefined) return ['cinza', 'Em aberto'];
  return Number(m.media_final) < 50 ? ['abaixo', 'Abaixo da média'] : ['ok', 'Na média'];
}

const Linha = memo(function Linha({ l, al, grupos, extra, notas, ed, conflitos, m, aj, liberado, pode, colunas,
                                    editar, aoTeclar, aoColar, abrirAjuste, abrirDetalhe, salvarAcrescimo }) {
  const atv = ativo(al);
  const [sitCls, sitTxt] = situacaoAluno(al, m);
  const podeCoord = pode.coordenar && atv;
  const podeCons = pode.conselho && atv;
  const mat = String(al.matricula_id);
  return (
    <tr className={atv ? '' : 'inativo'}>
      <td className="fixa c-num">{al.numero ?? ''}</td>
      <td className="fixa c-nome" title={al.ra ? `RA ${al.ra}` : undefined}>{al.nome}</td>
      <td className={`fixa c-sit ${sitCls}`}>{sitTxt}</td>
      <td className={`res final clicavel ${corMedia(m?.media_final)}`} onClick={() => abrirDetalhe(mat)} title="Ver composição e histórico">
        {media(m?.media_final)}
        {ORIGEM[m?.origem] && <span className={`origem o-${m.origem}`} title={ORIGEM[m.origem][1]}>{ORIGEM[m.origem][0]}</span>}
        {m?.bonus != null && m?.conselho == null && <span className="origem o-bonus" title="Com bônus">+</span>}
      </td>
      <td className="res">{media(m?.nota_bimestral)}</td>
      <td className="res">{media(m?.nota_continuas)}</td>
      <td className="res">{media(m?.nota_recuperacao)}</td>
      <td className="res">
        {pode.editar && atv ? (
          <select className="acrescimo" value={m?.acrescimo ?? ''} title="Arredondamento (acréscimo do professor)"
                  onChange={(e) => salvarAcrescimo(mat, e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">–</option>
            {ACRESCIMOS.map((v) => <option key={v} value={v}>{num(v)}</option>)}
          </select>
        ) : num(m?.acrescimo)}
      </td>
      <td className={`res ${podeCons ? 'clicavel' : ''}`} onClick={() => podeCons && abrirAjuste(mat, 'conselho')}
          title={aj?.conselho ? `${aj.conselho.justificativa || ''}\n${aj.conselho.por || ''} · ${dataHora(aj.conselho.em)}` : undefined}>
        {m?.conselho != null ? media(m.conselho) : (podeCons ? <span className="mais">+</span> : '')}
      </td>
      <td className={`res ${podeCoord ? 'clicavel' : ''}`} onClick={() => podeCoord && abrirAjuste(mat, 'bonus')}
          title={aj?.bonus ? `${aj.bonus.justificativa || ''}\n${aj.bonus.por || ''} · ${dataHora(aj.bonus.em)}` : undefined}>
        {m?.bonus != null ? num(m.bonus) : (podeCoord ? <span className="mais">+</span> : '')}
      </td>
      {grupos.map(({ b, avs }) => [
        ...(avs.length === 0 ? [<td key={`${b}-vazio`} className="vazio-col" />] : []),
        ...avs.map((a) => {
          const c = colunas.indexOf(a);
          const k = String(a.id);
          const editado = ed && k in ed;
          const texto = editado ? ed[k] : mostrarNota(notas?.[a.id]);
          const invalido = editado && !lerNota(texto).ok;
          const conf = conflitos[`${a.id}|${mat}`];
          const bloqueado = !pode.editar || !atv || !liberado[a.bloco];
          return (
            <td key={a.id} className={`nota ${editado ? 'editado' : ''} ${invalido ? 'invalido' : ''} ${conf ? 'conflito' : ''} ${Number(a.peso) === 0 ? 'peso0' : ''}`}
                title={conf ? `Alterado por ${conf.por || 'outra pessoa'} em ${dataHora(conf.em)} para ${conf.nao_avaliado_atual ? '-' : num(conf.valor_atual)}. Salve de novo para manter a sua nota.` : undefined}>
              <input value={texto} disabled={bloqueado} data-l={l} data-c={c} inputMode="decimal" aria-label={`${al.nome} – ${a.nome}`}
                     onChange={(e) => editar(mat, k, e.target.value)}
                     onFocus={(e) => e.target.select()}
                     onKeyDown={(e) => aoTeclar(e, l, c)} onPaste={(e) => aoColar(e, l, c)} />
            </td>
          );
        }),
        ...(extra ? [<td key={`${b}-mais`} className="mais-col" />] : []),
      ])}
    </tr>
  );
});

function Legenda() {
  return (
    <div className="dia-legenda">
      <span>Notas de 0 a 100 · <b>-</b> = não avaliado (não entra na média; diferente de zero)</span>
      <span>Enter/setas navegam · cole colunas do Excel/Planilhas · Ctrl+S salva</span>
      <span><span className="origem o-recuperacao">R</span> recuperação aplicada</span>
      <span><span className="origem o-conselho">C</span> nota do conselho</span>
      <span><span className="origem o-bonus">+</span> com bônus</span>
      <span>Clique na média final para ver a composição e o histórico</span>
    </div>
  );
}

// ============================================================
// Pacotes (B1–B4, C1–C6, R1–R4) — igual ao quadro "Pacotes" das planilhas
// ============================================================
function formDosPacotes(pacotes) {
  return Object.fromEntries(pacotes.map((p) => [p.codigo, {
    descricao: p.descricao || '',
    pct: Number(p.percentual) ? num(p.percentual) : '',
  }]));
}

function PainelPacotes({ dados, est, diarioId, bimestre, podeEditar, aoSalvar }) {
  const toast = useToast();
  const inicial = useMemo(() => formDosPacotes(dados.pacotes), [dados.pacotes]);
  const [form, setForm] = useState(inicial);
  const [irmaos, setIrmaos] = useState({});
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setForm(inicial); }, [inicial]);

  const sujo = Object.keys(inicial).some((c) => inicial[c].descricao !== (form[c]?.descricao ?? '') || String(inicial[c].pct) !== String(form[c]?.pct ?? ''));
  const pctDe = (c) => { const n = lerNum(form[c]?.pct || 0); return Number.isFinite(n) ? n : NaN; };
  const soma = (b) => BLOCOS[b].codigos.reduce((s, c) => s + (pctDe(c) || 0), 0);
  const set = (c, campo, v) => setForm((f) => ({ ...f, [c]: { ...(f[c] || { descricao: '', pct: '' }), [campo]: v } }));
  const qtdAv = (c) => dados.avaliacoes.filter((a) => a.pacote === c).length;

  const copiarAnterior = async () => {
    try {
      const ant = await chamar('diario_carregar', { p_diario_id: diarioId, p_bimestre: bimestre - 1 });
      if (!ant.pacotes.some((p) => Number(p.percentual) > 0 || p.descricao)) { toast.erro(`O ${bimestre - 1}º bimestre não tem pacotes configurados.`); return; }
      setForm(formDosPacotes(ant.pacotes));
      toast.info(`Pacotes do ${bimestre - 1}º bimestre copiados. Confira e clique em Salvar pacotes.`);
    } catch (e) { toast.erro(e.message); }
  };

  const salvar = async () => {
    for (const c of Object.keys(form)) {
      const n = pctDe(c);
      if (!Number.isFinite(n) || n < 0 || n > 100) { toast.erro(`${c}: percentual inválido`); return; }
    }
    for (const b of ['B', 'C', 'R']) {
      if (soma(b) > 100.001) { toast.erro(`${BLOCOS[b].nome}: os pacotes somam ${pctTxt(soma(b))} — o máximo é 100%.`); return; }
    }
    const lista = Object.entries(form).map(([codigo, v]) => ({ codigo, descricao: v.descricao, percentual: pctDe(codigo) || 0 }));
    const destinos = [diarioId, ...dados.irmaos.filter((i) => irmaos[i.id]).map((i) => i.id)];
    setSalvando(true);
    try {
      for (const id of destinos) {
        await chamar('diario_salvar_pacotes', { p_diario_id: id, p_bimestre: bimestre, p_pacotes: lista });
      }
      toast.ok(destinos.length > 1 ? `Pacotes salvos em ${destinos.length} turmas.` : 'Pacotes salvos.');
      setIrmaos({});
      await aoSalvar();
    } catch (e) { toast.erro(e.message); } finally { setSalvando(false); }
  };

  return (
    <section className="dia-pacotes">
      <div className="dia-pacotes-topo">
        <h3>Pacotes do {bimestre}º bimestre</h3>
        <p className="ajuda">
          Definidos entre professor e coordenação. Em cada bloco os percentuais precisam somar <b>100%</b> para liberar o lançamento.
          A nota do bloco é a média das avaliações de cada pacote × o % do pacote (só entre pacotes que já têm nota).
        </p>
      </div>
      <div className="pac-grid">
        {['B', 'C', 'R'].map((b) => {
          const s = soma(b);
          const semPeso = b !== 'R' && est.peso[b] === 0;
          const ok = Math.abs(s - 100) < 0.001;
          return (
            <div key={b} className={`pac-card g-${b} ${semPeso ? 'sem-peso' : ''}`}>
              <div className="pac-cab">
                <b>{BLOCOS[b].nome}</b>
                <span>{b === 'R' ? 'Para quem ficar abaixo de 50 (limite 50)' : `Peso: ${pesoTxt(est.peso[b])}`}</span>
              </div>
              {semPeso && <div className="pac-aviso">Este diário não usa {BLOCOS[b].nome} (peso 0% nas Diretrizes).</div>}
              <table>
                <thead><tr><th>Pacote</th><th>Descrição</th><th className="pct">Peso em %</th><th className="qtd" title="Avaliações lançadas no pacote">Aval.</th></tr></thead>
                <tbody>
                  {BLOCOS[b].codigos.map((c) => (
                    <tr key={c}>
                      <td><span className={`chip chip-${b}`}>{c}</span></td>
                      <td>
                        {podeEditar && !semPeso
                          ? <input value={form[c]?.descricao || ''} placeholder="sem desc." onChange={(e) => set(c, 'descricao', e.target.value)} />
                          : <span className={form[c]?.descricao ? '' : 'cinza'}>{form[c]?.descricao || 'sem desc.'}</span>}
                      </td>
                      <td className="pct">
                        {podeEditar && !semPeso
                          ? <input className="pct" inputMode="decimal" value={form[c]?.pct ?? ''} placeholder="0" onChange={(e) => set(c, 'pct', e.target.value)} />
                          : <span>{form[c]?.pct ? `${form[c].pct}%` : ''}</span>}
                      </td>
                      <td className="qtd">{qtdAv(c) || ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td />
                    <td className="total">TOTAL</td>
                    <td className="pct"><b>{pctTxt(s)}</b></td>
                    <td className="qtd">
                      {semPeso ? '' : ok ? <span className="st ok">Ok</span>
                        : s > 100 ? <span className="st erro">passou</span>
                        : (b === 'R' && s === 0) ? <span className="st cinza">—</span>
                        : <span className="st erro">falta {fN.format(100 - s)}%</span>}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        })}
      </div>
      {podeEditar && (
        <div className="dia-pacotes-acoes">
          {bimestre > 1 && <button className="btn btn-secundario" onClick={copiarAnterior}>Copiar do {bimestre - 1}º bimestre</button>}
          {dados.irmaos.length > 0 && (
            <span className="irmaos">
              Aplicar também em:
              {dados.irmaos.map((i) => (
                <label key={i.id}>
                  <input type="checkbox" checked={!!irmaos[i.id]} onChange={(e) => setIrmaos((x) => ({ ...x, [i.id]: e.target.checked }))} />
                  Turma {String(i.turma).replace(/^T/i, '')}
                </label>
              ))}
            </span>
          )}
          <span className="espaco" />
          {sujo && <button className="btn btn-secundario" onClick={() => setForm(inicial)}>Desfazer</button>}
          <button className="btn btn-primario" disabled={salvando || (!sujo && !Object.values(irmaos).some(Boolean))} onClick={salvar}>
            {salvando ? 'Salvando…' : 'Salvar pacotes'}
          </button>
        </div>
      )}
    </section>
  );
}

// ============================================================
// Modais
// ============================================================
function ModalAvaliacao({ dados, est, av, blocoInicial, diarioId, bimestre, fechar, aoSalvar }) {
  const toast = useToast();
  const blocosOk = ['B', 'C', 'R'].filter((b) => est.peso[b] > 0);
  const padrao = () => {
    const b = blocoInicial && blocosOk.includes(blocoInicial) ? blocoInicial : (blocosOk.includes('C') ? 'C' : blocosOk[0]);
    return BLOCOS[b].codigos.find((c) => Number(est.pac[c]?.percentual) > 0) || BLOCOS[b].codigos[0];
  };
  const [f, setF] = useState(av
    ? { nome: av.nome, data: av.data || '', pacote: av.pacote, peso: String(av.peso) }
    : { nome: '', data: new Date().toLocaleDateString('sv-SE'), pacote: padrao(), peso: '1' });
  const [salvando, setSalvando] = useState(false);
  const qtdNotas = av ? dados.notas.filter((n) => n[0] === av.id).length : 0;

  const salvar = async () => {
    setSalvando(true);
    try {
      await chamar('diario_salvar_avaliacao', { p: { id: av?.id, diario_id: diarioId, bimestre, nome: f.nome, data: f.data, pacote: f.pacote, peso: Number(f.peso) } });
      toast.ok('Avaliação salva.'); fechar(); aoSalvar();
    } catch (e) { toast.erro(e.message); } finally { setSalvando(false); }
  };
  const excluir = async () => {
    if (!window.confirm(`Excluir "${av.nome}"${qtdNotas ? ` e as ${qtdNotas} nota(s) lançadas nela` : ''}? (fica registrado no histórico)`)) return;
    try { await chamar('diario_excluir_avaliacao', { p_id: av.id }); toast.ok('Avaliação excluída.'); fechar(); aoSalvar(); }
    catch (e) { toast.erro(e.message); }
  };

  return (
    <Modal aberto fechar={fechar} titulo={av ? 'Editar avaliação' : 'Nova avaliação'}>
      <div className="dia-form">
        <label>Nome<input autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Prova mensal, Participação" /></label>
        <label>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label>Pacote
          <select value={f.pacote} onChange={(e) => setF({ ...f, pacote: e.target.value })}>
            {blocosOk.map((b) => (
              <optgroup key={b} label={BLOCOS[b].nome}>
                {BLOCOS[b].codigos.map((c) => {
                  const p = est.pac[c];
                  return <option key={c} value={c}>{c}{p?.descricao ? ` – ${p.descricao}` : ''} ({Number(p?.percentual) ? pctTxt(p.percentual) : 'sem %'})</option>;
                })}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Peso dentro do pacote
          <select value={f.peso} onChange={(e) => setF({ ...f, peso: e.target.value })}>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => <option key={p} value={p}>{p}{p === 0 ? ' (registra sem contar na média)' : ''}</option>)}
          </select>
        </label>
      </div>
      <div className="dia-modal-rodape">
        {av && <button className="btn btn-perigo" onClick={excluir}>Excluir</button>}
        <span className="espaco" />
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" disabled={salvando || !f.nome.trim()} onClick={salvar}>Salvar</button>
      </div>
    </Modal>
  );
}

function ModalAjuste({ dados, est, mat, campo, fechar, salvarAjuste }) {
  const toast = useToast();
  const al = dados.alunos.find((a) => String(a.matricula_id) === String(mat));
  const atual = est.ajustes[mat]?.[campo];
  const m = est.medias[mat] || {};
  const [valor, setValor] = useState(atual ? num(atual.valor) : '');
  const [just, setJust] = useState(atual?.justificativa || '');
  const [salvando, setSalvando] = useState(false);
  const titulo = campo === 'bonus' ? 'Bônus da coordenação' : 'Nota do conselho';

  const enviar = async (v) => {
    setSalvando(true);
    try { await salvarAjuste(mat, campo, v, just); toast.ok(v === null ? 'Removido (fica no histórico).' : 'Salvo.'); fechar(); }
    catch (e) { toast.erro(e.message); } finally { setSalvando(false); }
  };
  const salvar = () => {
    const v = lerNum(valor);
    if (String(valor).trim() === '' || !Number.isFinite(v)) { toast.erro('Informe um número.'); return; }
    if (!just.trim()) { toast.erro('A justificativa é obrigatória.'); return; }
    enviar(v);
  };

  return (
    <Modal aberto fechar={fechar} titulo={`${titulo} – ${al?.nome || ''}`}>
      <p className="ajuda">
        Média calculada: <b>{media(m.media_calculada) || '—'}</b>
        {m.apos_recuperacao != null && m.apos_recuperacao !== m.media_calculada && <> · após recuperação: <b>{media(m.apos_recuperacao)}</b></>}
        <br />
        {campo === 'bonus'
          ? 'O bônus (até 10 pontos) é somado no final, a pedido do professor — por exemplo, participação no Fórum de debates.'
          : 'A nota do conselho passa a ser a média final do bimestre: arredondamento e bônus deixam de somar (continuam registrados). A nota calculada continua guardada e visível no histórico.'}
      </p>
      <div className="dia-form">
        <label>{campo === 'bonus' ? 'Pontos (até 10)' : 'Nota (0 a 100)'}<input autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
        <label>Justificativa (obrigatória)
          <textarea rows={3} value={just} onChange={(e) => setJust(e.target.value)}
                    placeholder={campo === 'bonus' ? 'Ex.: participação no Fórum de debates (pedido do prof. …)' : 'Ex.: decisão do conselho de classe de …'} />
        </label>
      </div>
      {atual && <p className="ajuda">Registrado por {atual.por || '—'} em {dataHora(atual.em)}.</p>}
      <div className="dia-modal-rodape">
        {atual && <button className="btn btn-perigo" disabled={salvando} onClick={() => enviar(null)}>Remover</button>}
        <span className="espaco" />
        <button className="btn btn-secundario" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" disabled={salvando} onClick={salvar}>Salvar</button>
      </div>
    </Modal>
  );
}

function ModalDetalhe({ dados, est, mat, diarioId, bimestre, fechar }) {
  const al = dados.alunos.find((a) => String(a.matricula_id) === String(mat));
  const m = est.medias[mat] || {};
  const aj = est.ajustes[mat] || {};
  const d = dados.diario;
  const [hist, setHist] = useState(null);
  const [erro, setErro] = useState(null);
  useEffect(() => {
    let vivo = true;
    rpc('diario_historico', { p_diario_id: diarioId, p_bimestre: bimestre, p_matricula_id: Number(mat) })
      .then((h) => { if (vivo) setHist(h || []); }).catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [diarioId, bimestre, mat]);

  const linha = (rotulo, valor, extra, destaque) => (
    <tr className={destaque ? 'destaque' : ''}><td>{rotulo}</td><td className="num">{valor}</td><td className="extra">{extra}</td></tr>
  );
  const recAplicada = m.apos_recuperacao != null && m.apos_recuperacao !== m.media_calculada;
  return (
    <Modal aberto largo fechar={fechar} titulo={`${al?.nome || ''} – ${bimestre}º bimestre`}>
      <table className="dia-composicao">
        <tbody>
          {linha('Prova bimestral', media(m.nota_bimestral) || '—', `peso ${pesoTxt(d.peso_bimestral)}`)}
          {linha('Contínuas', media(m.nota_continuas) || '—', `peso ${pesoTxt(d.peso_continuas)}`)}
          {linha('Média calculada', media(m.media_calculada) || '—', '', true)}
          {linha('Recuperação', media(m.nota_recuperacao) || '—',
            m.nota_recuperacao != null
              ? (recAplicada ? `aplicada: resultado ${media(m.apos_recuperacao)} (máx. entre média e recuperação, limite 50)` : 'não aplicada (só vale se média + arredondamento + bônus ficar abaixo de 50 e ela for maior que a média)')
              : 'só vale se média + arredondamento + bônus < 50')}
          {linha('Conselho', m.conselho != null ? media(m.conselho) : '—', aj.conselho?.justificativa ? `“${aj.conselho.justificativa}” · ${aj.conselho.por || ''}` : 'substitui o resultado')}
          {linha('Arredondamento (professor)', num(m.acrescimo) || '—', m.conselho != null && m.acrescimo != null ? 'não aplicado: há nota do conselho' : '0,1 a 0,9')}
          {linha('Bônus (coordenação)', num(m.bonus) || '—', m.conselho != null && m.bonus != null ? 'não aplicado: há nota do conselho' : (aj.bonus?.justificativa ? `“${aj.bonus.justificativa}” · ${aj.bonus.por || ''}` : 'até 10 pontos'))}
          {linha('Média final', media(m.media_final) || '—', 'limite 100', true)}
        </tbody>
      </table>
      <h4 className="dia-h4">Histórico de alterações</h4>
      {erro ? <div className="erro-box">{erro}</div> : !hist ? <Carregando /> : !hist.length ? (
        <p className="ajuda">Nenhuma alteração registrada para este aluno neste bimestre.</p>
      ) : (
        <table className="dia-historico">
          <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Antes</th><th>Depois</th><th>Obs.</th></tr></thead>
          <tbody>
            {hist.map((h, i) => (
              <tr key={i}>
                <td>{dataHora(h.em)}</td>
                <td>{h.usuario || '—'}</td>
                <td>{h.oque}</td>
                <td>{h.antes === '-' ? '-' : num(h.antes) || '—'}</td>
                <td>{h.depois === '-' || h.depois === 'removido' ? h.depois : num(h.depois) || '(vazio)'}</td>
                <td className="extra">{h.obs || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

function exportarCsv(dados, est, bimestre) {
  const cab = ['Nº', 'RA', 'Estudante', 'Situação', 'Média final', 'Prova bim.', 'Contínuas', 'Recup.', 'Arredond.', 'Conselho', 'Bônus',
               ...est.colunas.map((a) => `${a.nome} [${a.pacote} p${a.peso}]`)];
  const linhas = dados.alunos.map((al) => {
    const m = est.medias[al.matricula_id] || {};
    return [al.numero, al.ra, al.nome, situacaoAluno(al, m)[1], media(m.media_final), media(m.nota_bimestral), media(m.nota_continuas),
            media(m.nota_recuperacao), num(m.acrescimo), media(m.conselho), num(m.bonus),
            ...est.colunas.map((a) => mostrarNota(est.notas[al.matricula_id]?.[a.id]))];
  });
  const csv = [cab, ...linhas].map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  const d = dados.diario;
  a.download = `${d.materia}_${d.serie}_${d.turma}_${bimestre}bim.csv`.replace(/[^\wºª.-]+/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ============================================================
// Média anual · recuperação final · conselho final
// ============================================================
function Anual({ diarioId }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [modal, setModal] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const [i, a] = await Promise.all([chamar('diario_carregar', { p_diario_id: diarioId, p_bimestre: 1 }), chamar('diario_anual', { p_diario_id: diarioId })]);
      setInfo(i); setDados(a); setErro(null);
    } catch (e) { setErro(e.message); }
  }, [diarioId]);
  useEffect(() => { carregar(); }, [carregar]);

  const gravar = async (mat, tipo, valor, justificativa) => {
    await chamar('diario_salvar_final', { p_diario_id: diarioId, p_matricula_id: mat, p_tipo: tipo, p_valor: valor, p_justificativa: justificativa || null });
    await carregar();
  };
  const salvarRec = async (a, campo) => {
    const t = campo.value.trim();
    if (t === num(a.rec_final)) return;
    const v = t === '' ? null : lerNum(t);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) { toast.erro('Recuperação final: use uma nota de 0 a 100.'); campo.value = num(a.rec_final); return; }
    try { await gravar(a.matricula_id, 'recuperacao_final', v); toast.ok('Recuperação final salva.'); }
    catch (e) { toast.erro(e.message); campo.value = num(a.rec_final); }
  };

  if (erro && !dados) return <div className="erro-box">{erro}</div>;
  if (!info || !dados) return <Carregando msg="Carregando médias..." />;
  const pode = dados.permissoes.lancar;
  const aluno = modal && dados.linhas.find((l) => l.matricula_id === modal);

  return (
    <>
      <Cabecalho d={info.diario} aba="anual" diarioId={diarioId} />
      {!dados.aberto && <div className="dia-faixa info"><b>Notas finais fechadas.</b>&nbsp;Só a coordenação de série pode corrigir.</div>}
      <div className="dia-faixa leve">
        Média anual = média simples dos bimestres. Recuperação final (média abaixo de 50): se chegar a 50, vale 50; se não, vale a maior. O conselho final substitui o resultado.
      </div>
      <div className="dia-grade-wrap">
        <table className="dia-grade anual">
          <thead>
            <tr className="l1">
              <th className="fixa c-num">Nº</th><th className="fixa c-nome">Estudante</th>
              <th className="res">1º bim</th><th className="res">2º bim</th><th className="res">3º bim</th><th className="res">4º bim</th>
              <th className="res">Média anual</th><th className="res">Recup. final</th><th className="res">Conselho final</th>
              <th className="res final">Resultado final</th><th className="res">Situação</th>
            </tr>
          </thead>
          <tbody>
            {dados.linhas.map((a) => {
              const atv = a.situacao === 'ativo';
              const abaixoMedia = a.media_anual != null && Number(a.media_anual) < 50;
              const sit = !atv ? (SITUACAO[a.situacao] || a.situacao)
                : a.resultado_final == null ? 'Em aberto'
                : a.reprovado ? 'Reprovado (bimestre devido)'
                : Number(a.resultado_final) >= 50 ? (a.conselho_final != null && (a.devidos > 0 || Number(a.media_anual) < 50) ? 'Aprovado pelo conselho' : 'Na média')
                : a.rec_final == null && a.conselho_final == null && a.bimestres === 4 ? 'Em recuperação final' : 'Abaixo da média';
              return (
                <tr key={a.matricula_id} className={atv ? '' : 'inativo'}>
                  <td className="fixa c-num">{a.numero ?? ''}</td>
                  <td className="fixa c-nome"><a href={`#/aluno/${a.matricula_id}`} title="Abrir boletim do aluno">{a.nome}</a></td>
                  {[a.b1, a.b2, a.b3, a.b4].map((v, i) => <td key={i} className={`res ${corMedia(v)}`}>{media(v)}</td>)}
                  <td className={`res ${corMedia(a.media_anual)}`}>
                    {media(a.media_anual)}{a.bimestres > 0 && a.bimestres < 4 ? <small className="parcial"> parcial</small> : null}
                  </td>
                  <td className="res">
                    {pode && atv && abaixoMedia
                      ? <input key={`${a.matricula_id}-${a.rec_final}`} className="rec-final" inputMode="decimal" defaultValue={num(a.rec_final)} aria-label={`Recuperação final – ${a.nome}`}
                               onBlur={(e) => salvarRec(a, e.target)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
                      : num(a.rec_final)}
                  </td>
                  <td className={`res ${(pode && atv) || a.historico.length ? 'clicavel' : ''}`} onClick={() => ((pode && atv) || a.historico.length) && setModal(a.matricula_id)}>
                    {a.conselho_final != null ? media(a.conselho_final) : (pode && atv && a.media_anual != null ? <span className="mais">+</span> : '')}
                  </td>
                  <td className={`res final ${corMedia(a.resultado_final)}`}>
                    {media(a.resultado_final)}
                    {ORIGEM_FINAL[a.origem] && <span className={`origem o-${a.origem}`} title={ORIGEM_FINAL[a.origem][1]}>{ORIGEM_FINAL[a.origem][0]}</span>}
                  </td>
                  <td className={`res ${atv ? (a.reprovado ? 'abaixo' : corMedia(a.resultado_final)) : ''}`} title={a.reprovado ? `Bimestres abaixo de 50: ${a.devidos}. Só o conselho final com nota 50 ou mais aprova.` : undefined}>{sit}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="dia-legenda">
        <span><span className="origem o-recuperacao">R</span> recuperação final aplicada</span>
        <span><span className="origem o-conselho">C</span> conselho final</span>
        <span>Recuperação final: digite e tecle Enter</span>
      </div>
      {aluno && <ModalFinal aluno={aluno} pode={pode && aluno.situacao === 'ativo'} fechar={() => setModal(null)} gravar={gravar} />}
    </>
  );
}

const ORIGEM_FINAL = { recuperacao: ['R', 'Recuperação final aplicada'], conselho: ['C', 'Nota do conselho final'] };

function ModalFinal({ aluno, pode, fechar, gravar }) {
  const toast = useToast();
  const [valor, setValor] = useState(num(aluno.conselho_final));
  const [just, setJust] = useState(aluno.historico.find((h) => h.tipo === 'conselho_final')?.justificativa || '');
  const [salvando, setSalvando] = useState(false);
  const enviar = async (v) => {
    setSalvando(true);
    try { await gravar(aluno.matricula_id, 'conselho_final', v, just); toast.ok(v === null ? 'Removido (fica no histórico).' : 'Salvo.'); fechar(); }
    catch (e) { toast.erro(e.message); setSalvando(false); }
  };
  const salvar = () => {
    const v = lerNum(valor);
    if (String(valor).trim() === '' || !Number.isFinite(v)) { toast.erro('Informe um número.'); return; }
    if (!just.trim()) { toast.erro('A justificativa é obrigatória.'); return; }
    enviar(v);
  };
  return (
    <Modal aberto largo fechar={fechar} titulo={`Conselho final – ${aluno.nome}`}>
      <p className="ajuda">Média anual: <b>{media(aluno.media_anual) || '—'}</b>{aluno.rec_final != null && <> · recuperação final: <b>{media(aluno.rec_final)}</b></>}</p>
      {pode && (
        <div className="dia-form">
          <label>Nota (0 a 100)<input autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
          <label>Justificativa (obrigatória)<textarea rows={3} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: decisão do conselho final, conforme o regimento" /></label>
        </div>
      )}
      {aluno.historico.length > 0 && (
        <>
          <h4 className="dia-h4">Histórico das notas finais</h4>
          <table className="dia-historico">
            <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Nota</th><th>Obs.</th></tr></thead>
            <tbody>{aluno.historico.map((h, i) => (
              <tr key={i}><td>{dataHora(h.em)}</td><td>{h.por || '—'}</td><td>{h.tipo === 'conselho_final' ? 'Conselho final' : 'Recuperação final'}</td>
                <td>{h.valor == null ? 'removido' : num(h.valor)}</td><td className="extra">{h.justificativa || ''}</td></tr>
            ))}</tbody>
          </table>
        </>
      )}
      <div className="dia-modal-rodape">
        {pode && aluno.conselho_final != null && <button className="btn btn-perigo" disabled={salvando} onClick={() => enviar(null)}>Remover</button>}
        <span className="espaco" />
        <button className="btn btn-secundario" onClick={fechar}>{pode ? 'Cancelar' : 'Fechar'}</button>
        {pode && <button className="btn btn-primario" disabled={salvando} onClick={salvar}>Salvar</button>}
      </div>
    </Modal>
  );
}
