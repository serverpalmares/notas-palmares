import { useMemo, useState } from 'react';
import { rpc, tabela, gravar } from '../lib/supabase';
import { Lock } from 'lucide-react';
import { useDados, useToast, Carregando, Erro, Modal } from '../ui';
import { Atribuicoes } from './Admin';
import { Horarios, Calendario } from './SecretariaAulas';
import Relatorios from './Relatorios';

// ============================================================
// Secretaria — mesmo layout da Administração (v0.1)
// Rotas: #/secretaria/alunos · turmas · matriz · atribuicoes[/email] · horarios · calendario · relatorios
// ============================================================

const SECOES = [['alunos', 'Alunos'], ['turmas', 'Turmas'], ['matriz', 'Matriz curricular'], ['atribuicoes', 'Atribuições'], ['horarios', 'Horários'], ['calendario', 'Calendário'], ['relatorios', 'Relatórios']];
const SITUACOES = [['ativo', 'Ativo'], ['transferido', 'Transferido'], ['desistente', 'Desistente'], ['trancado', 'Trancado']];

async function rpcOk(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

const nomeTurma = (t, qtdNaSerie) => (qtdNaSerie > 1 ? `${t.series?.nome} – Turma ${String(t.nome).replace(/^T/i, '')}` : t.series?.nome);

// anos com turmas (mais recente primeiro)
function useAnos() {
  const q = useDados(() => tabela('turmas', (x) => x.select('ano_letivo')), []);
  const anos = useMemo(() => {
    const s = [...new Set((q.dados || []).map((t) => t.ano_letivo))].sort((a, b) => b - a);
    return s.length ? s : [new Date().getFullYear()];
  }, [q.dados]);
  return { anos, carregando: q.carregando && !q.dados };
}

function SeletorAno({ anos, ano, setAno }) {
  return anos.length > 1 ? <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>{anos.map((a) => <option key={a}>{a}</option>)}</select> : null;
}

export default function Secretaria({ params = [] }) {
  const secao = SECOES.some(([k]) => k === params[0]) ? params[0] : 'alunos';
  return (
    <div className="adm">
      <div className="cabecalho-pagina"><h1>Secretaria</h1></div>
      <div className="abas-sub">
        {SECOES.map(([k, t]) => <a key={k} href={`#/secretaria/${k}`} className={secao === k ? 'ativa' : ''}>{t}</a>)}
      </div>
      {secao === 'alunos' && <Alunos />}
      {secao === 'turmas' && <Turmas />}
      {secao === 'matriz' && <Matriz />}
      {secao === 'atribuicoes' && <Atribuicoes emailUrl={decodeURIComponent(params[1] || '')} coordenacao={false} rota="secretaria" />}
      {secao === 'horarios' && <Horarios />}
      {secao === 'calendario' && <Calendario />}
      {secao === 'relatorios' && <Relatorios />}
    </div>
  );
}

/* ------------------------------ Turmas do ano (compartilhado) ------------------------------ */
function useTurmas(ano) {
  return useDados(() => tabela('turmas', (q) => q.select('id, nome, ativa, serie_id, series(nome, ordem)').eq('ano_letivo', ano)), [ano]);
}
function ordenarTurmas(turmas) {
  const qtd = {};
  turmas.filter((t) => t.ativa).forEach((t) => { qtd[t.serie_id] = (qtd[t.serie_id] || 0) + 1; });
  return [...turmas]
    .sort((a, b) => (a.series?.ordem ?? 99) - (b.series?.ordem ?? 99) || a.nome.localeCompare(b.nome))
    .map((t) => ({ ...t, rotulo: nomeTurma(t, Math.max(qtd[t.serie_id] || 0, 1)) + (t.ativa ? '' : ' (fechada)') }));
}

/* ------------------------------ Renumerar chamada (com prévia, confirmação e trava) ------------------------------ */
// Liberado para Secretaria/Admin enquanto a turma não tem notas nem chamadas. Depois disso, só o Admin, digitando RENUMERAR.
function ModalRenumerar({ turma, turmaId, previa, fechar, aoConcluir }) {
  const toast = useToast();
  const [texto, setTexto] = useState('');
  const [aplicando, setAplicando] = useState(false);
  const p = previa.dados;
  const mudam = (p?.alunos || []).filter((a) => a.atual !== a.novo);
  const podeConfirmar = p?.pode && mudam.length > 0 && (!p.exige_digitar || texto.trim().toUpperCase() === 'RENUMERAR');

  async function aplicar() {
    setAplicando(true);
    try {
      const r = await rpcOk('renumerar_turma', { p_turma_id: turmaId, p_confirmacao: p.exige_digitar ? texto.trim() : null });
      toast.ok(`Números de chamada refeitos (${r.alterados} aluno${r.alterados === 1 ? '' : 's'}).`);
      aoConcluir();
    } catch (e) { toast.erro(e.message); }
    setAplicando(false);
  }

  return (
    <Modal aberto fechar={fechar} titulo={`Renumerar chamada — ${turma}`} largo>
      {previa.carregando && !p && <Carregando />}
      {previa.erro && <Erro msg={previa.erro} />}
      {p && (
        <div className="renumerar">
          {!p.pode ? (
            <div className="aviso aviso-erro">
              <Lock size={14} style={{ verticalAlign: '-2px' }} /> <b>Renumerar está travado.</b> {p.motivo} Mudar os números agora
              bagunçaria as listas de chamada, diários e boletins já usados. Se for realmente necessário, peça ao Administrador.
            </div>
          ) : (
            <>
              <div className="aviso aviso-warn">
                Os números de chamada serão refeitos em <b>ordem alfabética</b> (alunos ativos primeiro). Use só no <b>começo do ano</b>:
                depois que houver notas e chamadas, a renumeração fica travada. Aluno que entrar no meio do ano recebe o próximo número automaticamente.
              </div>
              {p.exige_digitar && (
                <div className="aviso aviso-erro">
                  <b>Atenção:</b> {p.motivo} Como Administrador você pode renumerar mesmo assim, mas os números mudarão em todas as listas,
                  diários e boletins. Para confirmar, digite <b>RENUMERAR</b>:
                  <input className="renumerar-digite" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="RENUMERAR" autoFocus />
                </div>
              )}
            </>
          )}
          {mudam.length === 0
            ? <p className="cinza" style={{ margin: '10px 0' }}>Os números já estão em ordem alfabética — nada a mudar.</p>
            : (
              <div className="renumerar-lista">
                <table className="tabela">
                  <thead><tr><th>Aluno</th><th className="num">Nº atual</th><th className="num">Nº novo</th></tr></thead>
                  <tbody>
                    {p.alunos.map((a) => (
                      <tr key={a.matricula_id} className={a.atual !== a.novo ? 'muda' : 'cinza'}>
                        <td>{a.nome}{a.situacao !== 'ativo' && <small className="cinza"> · {a.situacao}</small>}</td>
                        <td className="num">{a.atual ?? '—'}</td>
                        <td className="num"><b>{a.novo}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          <div className="saida-botoes" style={{ marginTop: 12 }}>
            <button className="btn" onClick={fechar} disabled={aplicando}>{p.pode ? 'Cancelar' : 'Fechar'}</button>
            {p.pode && (
              <button className="btn primario" onClick={aplicar} disabled={!podeConfirmar || aplicando}>
                {aplicando ? 'Renumerando…' : `Renumerar ${mudam.length} aluno${mudam.length === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------ Alunos ------------------------------ */
function Alunos() {
  const toast = useToast();
  const { anos, carregando: carAnos } = useAnos();
  const [anoEsc, setAno] = useState(null);
  const ano = anoEsc || anos[0];
  const [filtroTurma, setFiltroTurma] = useState('');
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState({ nome: '', ra: '', turma: '' });
  const [salvando, setSalvando] = useState(false);
  const [renumerarAberto, setRenumerarAberto] = useState(false);
  const previa = useDados(() => (filtroTurma ? rpcOk('renumerar_previa', { p_turma_id: Number(filtroTurma) }) : Promise.resolve(null)), [filtroTurma]);
  const travado = !!previa.dados?.movimento;

  const turmasQ = useTurmas(ano);
  const turmas = useMemo(() => ordenarTurmas(turmasQ.dados || []), [turmasQ.dados]);
  const abertas = turmas.filter((t) => t.ativa);
  const m = useDados(() => tabela('matriculas', (q) => q
    .select('id, numero, situacao, turma_id, aluno_id, alunos(id, nome, ra)')
    .eq('ano_letivo', ano).limit(5000)), [ano]);

  if (carAnos || (turmasQ.carregando && !turmasQ.dados) || (m.carregando && !m.dados)) return <Carregando />;
  if (turmasQ.erro || m.erro) return <Erro msg={turmasQ.erro || m.erro} />;

  const ordemTurma = Object.fromEntries(turmas.map((t, i) => [t.id, i]));
  const rotulo = Object.fromEntries(turmas.map((t) => [t.id, t.rotulo]));
  const b = busca.toLowerCase();
  const lista = m.dados
    .filter((x) => !filtroTurma || String(x.turma_id) === filtroTurma)
    .filter((x) => !b || `${x.alunos?.nome} ${x.alunos?.ra || ''}`.toLowerCase().includes(b))
    .sort((a, c) => (ordemTurma[a.turma_id] ?? 99) - (ordemTurma[c.turma_id] ?? 99) || (a.situacao !== 'ativo') - (c.situacao !== 'ativo') || (a.numero ?? 999) - (c.numero ?? 999));
  const ativos = m.dados.filter((x) => x.situacao === 'ativo').length;

  const recarregar = () => { m.recarregar(); turmasQ.recarregar(); };
  const acao = async (fn, msgOk) => {
    try { const r = await fn(); if (msgOk) toast.ok(typeof msgOk === 'function' ? msgOk(r) : msgOk); recarregar(); } catch (e) { toast.erro(e.message); recarregar(); }
  };

  const incluir = async (e) => {
    e.preventDefault();
    const turma = novo.turma || filtroTurma;
    if (!novo.nome.trim() || !turma) { toast.erro('Informe o nome e a turma.'); return; }
    setSalvando(true);
    await acao(() => rpcOk('incluir_aluno', { p_nome: novo.nome, p_ra: novo.ra || null, p_turma_id: Number(turma) }), 'Aluno incluído.');
    setNovo({ nome: '', ra: '', turma: novo.turma });
    setSalvando(false);
  };
  const mover = (x, destino) => acao(() => rpcOk('mover_aluno', { p_matricula_id: x.id, p_turma_id: Number(destino) }),
    (r) => (r.historico_mantido ? 'Aluno movido. A matrícula antiga ficou como transferida, com as notas guardadas.' : 'Aluno movido de turma.'));
  const situacao = (x, s) => acao(() => rpcOk('situacao_matricula_set', { p_matricula_id: x.id, p_situacao: s }));
  const excluir = (x) => {
    if (!window.confirm(`Excluir ${x.alunos?.nome} do sistema? Isso não pode ser desfeito.`)) return;
    acao(() => rpcOk('excluir_aluno', { p_aluno_id: x.aluno_id }), 'Aluno excluído.');
  };

  return (
    <div>
      <form className="form linha" onSubmit={incluir}>
        <input placeholder="Nome do novo aluno" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} style={{ flex: 2 }} />
        <input placeholder="RA (opcional)" value={novo.ra} onChange={(e) => setNovo({ ...novo, ra: e.target.value })} />
        <select value={novo.turma || filtroTurma} onChange={(e) => setNovo({ ...novo, turma: e.target.value })}>
          <option value="">Turma…</option>
          {abertas.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        <button className="btn primario" disabled={salvando}>{salvando ? 'Incluindo…' : 'Incluir aluno'}</button>
      </form>
      <div className="filtros">
        <SeletorAno anos={anos} ano={ano} setAno={(a) => { setAno(a); setFiltroTurma(''); }} />
        <select value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)}>
          <option value="">Todas as turmas</option>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        <input type="search" placeholder="Buscar nome ou RA…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {filtroTurma && (
          <button className="btn pequeno" onClick={() => { previa.recarregar(); setRenumerarAberto(true); }}
                  title={travado ? 'Travado: a turma já tem notas ou chamadas lançadas' : 'Refaz os números de chamada em ordem alfabética (só no começo do ano)'}>
            {travado && <Lock size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />}Renumerar chamada
          </button>
        )}
        <small className="cinza">{ativos} alunos ativos em {ano}</small>
      </div>
      {renumerarAberto && (
        <ModalRenumerar turma={rotulo[filtroTurma] || ''} turmaId={Number(filtroTurma)} previa={previa}
                        fechar={() => setRenumerarAberto(false)} aoConcluir={() => { setRenumerarAberto(false); recarregar(); previa.recarregar(); }} />
      )}
      <table className="tabela">
        <thead><tr><th className="num">Nº</th><th>Nome</th><th>RA</th><th>Turma</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          {lista.map((x) => (
            <tr key={x.id} className={x.situacao === 'ativo' ? '' : 'inativo'}>
              <td className="num">{x.numero ?? ''}</td>
              <td><a href={`#/aluno/${x.id}`} title="Abrir boletim e cadastro">{x.alunos?.nome}</a></td>
              <td><small>{x.alunos?.ra || ''}</small></td>
              <td>
                {x.situacao === 'ativo' ? (
                  <select className="inline" value={x.turma_id} onChange={(e) => mover(x, e.target.value)}>
                    {abertas.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
                    {!abertas.some((t) => t.id === x.turma_id) && <option value={x.turma_id}>{rotulo[x.turma_id]}</option>}
                  </select>
                ) : rotulo[x.turma_id]}
              </td>
              <td>
                <select className="inline" value={x.situacao} onChange={(e) => situacao(x, e.target.value)}>
                  {SITUACOES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </td>
              <td className="acoes"><button className="btn pequeno perigo" onClick={() => excluir(x)}>Excluir</button></td>
            </tr>
          ))}
          {!lista.length && <tr><td colSpan={6} className="vazio">Nenhum aluno encontrado.</td></tr>}
        </tbody>
      </table>
      <p className="ajuda" style={{ marginTop: 10 }}>Mudar a turma de um aluno sem notas só troca a sala. Se ele já tiver notas, a matrícula antiga fica como <b>transferido</b> (com as notas) e é criada uma nova na turma de destino. Aluno com notas não pode ser excluído: use a situação.</p>
    </div>
  );
}

/* ------------------------------ Turmas ------------------------------ */
function Turmas() {
  const toast = useToast();
  const { anos, carregando: carAnos } = useAnos();
  const [anoEsc, setAno] = useState(null);
  const ano = anoEsc || anos[0];
  const series = useDados(() => tabela('series', (q) => q.order('ordem')), []);
  const turmasQ = useTurmas(ano);
  const contagem = useDados(() => Promise.all([
    tabela('matriculas', (q) => q.select('turma_id').eq('ano_letivo', ano).eq('situacao', 'ativo').limit(5000)),
    tabela('diarios', (q) => q.select('turma_id').eq('ano_letivo', ano).limit(5000)),
  ]), [ano]);
  const [nova, setNova] = useState({ serie: '', nome: '' });
  const [juntar, setJuntar] = useState({});

  if (carAnos || (turmasQ.carregando && !turmasQ.dados) || (series.carregando && !series.dados)) return <Carregando />;
  if (turmasQ.erro) return <Erro msg={turmasQ.erro} />;
  const turmas = ordenarTurmas(turmasQ.dados);
  const [mats, diarios] = contagem.dados || [[], []];
  const conta = (lista, id) => lista.filter((x) => x.turma_id === id).length;
  const recarregar = () => { turmasQ.recarregar(); contagem.recarregar(); };

  const sugerirNome = (serieId) => {
    const usados = turmas.filter((t) => String(t.serie_id) === String(serieId)).map((t) => t.nome);
    let i = 1; while (usados.includes(`T${i}`)) i++;
    return `T${i}`;
  };
  const abrir = async (e) => {
    e.preventDefault();
    if (!nova.serie) { toast.erro('Escolha a série.'); return; }
    const nome = (nova.nome || sugerirNome(nova.serie)).trim().toUpperCase();
    try {
      const existente = turmas.find((t) => String(t.serie_id) === String(nova.serie) && t.nome === nome);
      if (existente) await gravar('turmas', (q) => q.update({ ativa: true }).eq('id', existente.id));
      else await gravar('turmas', (q) => q.insert({ serie_id: Number(nova.serie), nome, ano_letivo: ano }));
      toast.ok('Turma aberta. Os diários foram criados a partir da matriz curricular.');
      setNova({ serie: '', nome: '' }); recarregar();
    } catch (err) { toast.erro(err.message); }
  };
  const fechar = async (t) => {
    const destino = juntar[t.id];
    const msg = destino
      ? `Fechar ${t.rotulo} e mover os ${conta(mats, t.id)} alunos ativos para ${turmas.find((x) => String(x.id) === destino)?.rotulo}?`
      : `Fechar ${t.rotulo}? A turma continua consultável, com as notas.`;
    if (!window.confirm(msg)) return;
    try {
      const r = await rpcOk('fechar_turma', { p_turma_id: t.id, p_destino_id: destino ? Number(destino) : null });
      toast.ok(destino ? `Turmas unidas: ${r.movidos} alunos movidos.` : 'Turma fechada.');
      recarregar();
    } catch (err) { toast.erro(err.message); }
  };
  const reabrir = async (t) => {
    try { await gravar('turmas', (q) => q.update({ ativa: true }).eq('id', t.id)); toast.ok('Turma reaberta.'); recarregar(); } catch (err) { toast.erro(err.message); }
  };

  return (
    <div>
      <form className="form linha" onSubmit={abrir}>
        <select value={nova.serie} onChange={(e) => setNova({ serie: e.target.value, nome: e.target.value ? sugerirNome(e.target.value) : '' })}>
          <option value="">Série…</option>
          {series.dados.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
        <input placeholder="Turma (ex.: T2)" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} style={{ maxWidth: 140 }} />
        <button className="btn primario">Abrir turma em {ano}</button>
      </form>
      <div className="filtros"><SeletorAno anos={anos} ano={ano} setAno={setAno} /><small className="cinza">{turmas.filter((t) => t.ativa).length} turmas abertas em {ano}</small></div>
      <table className="tabela">
        <thead><tr><th>Turma</th><th className="num">Alunos ativos</th><th className="num">Diários</th><th>Situação</th><th>Juntar com</th><th></th></tr></thead>
        <tbody>
          {turmas.map((t) => (
            <tr key={t.id} className={t.ativa ? '' : 'inativo'}>
              <td>{t.rotulo}</td>
              <td className="num">{conta(mats, t.id)}</td>
              <td className="num">{conta(diarios, t.id)}</td>
              <td>{t.ativa ? 'Aberta' : 'Fechada'}</td>
              <td>
                {t.ativa && (
                  <select className="inline" value={juntar[t.id] || ''} onChange={(e) => setJuntar({ ...juntar, [t.id]: e.target.value })}>
                    <option value="">—</option>
                    {turmas.filter((o) => o.ativa && o.id !== t.id && o.serie_id === t.serie_id).map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
                  </select>
                )}
              </td>
              <td className="acoes">
                {t.ativa
                  ? <button className="btn pequeno perigo" onClick={() => fechar(t)}>{juntar[t.id] ? 'Juntar e fechar' : 'Fechar'}</button>
                  : <button className="btn pequeno" onClick={() => reabrir(t)}>Reabrir</button>}
              </td>
            </tr>
          ))}
          {!turmas.length && <tr><td colSpan={6} className="vazio">Nenhuma turma em {ano}.</td></tr>}
        </tbody>
      </table>
      <p className="ajuda" style={{ marginTop: 10 }}>Ao abrir uma turma, os diários são criados conforme a matriz curricular da série. Para juntar duas turmas, escolha em "Juntar com" a turma que vai receber os alunos.</p>
    </div>
  );
}

/* ------------------------------ Matriz curricular ------------------------------ */
function Matriz() {
  const toast = useToast();
  const { anos, carregando: carAnos } = useAnos();
  const [anoEsc, setAno] = useState(null);
  const ano = anoEsc || anos[0];
  const base = useDados(() => Promise.all([
    tabela('series', (q) => q.order('ordem')),
    tabela('areas', (q) => q.order('ordem')),
    tabela('materias', (q) => q.order('ordem')),
  ]), []);
  const grade = useDados(() => tabela('grade_curricular', (q) => q.select('id, serie_id, materia_id, ativa').eq('ano_letivo', ano)), [ano]);
  const [nova, setNova] = useState({ nome: '', area: '' });
  const [inativas, setInativas] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  if (carAnos || (base.carregando && !base.dados) || (grade.carregando && !grade.dados)) return <Carregando />;
  if (base.erro || grade.erro) return <Erro msg={base.erro || grade.erro} />;
  const [series, areas, materias] = base.dados;
  const g = new Map(grade.dados.map((x) => [`${x.serie_id}-${x.materia_id}`, x]));
  const marcado = (s, mm) => !!g.get(`${s}-${mm}`)?.ativa;

  const alternar = async (serieId, materiaId, ligar) => {
    setOcupado(true);
    try {
      const atual = g.get(`${serieId}-${materiaId}`);
      if (atual) await gravar('grade_curricular', (q) => q.update({ ativa: ligar }).eq('id', atual.id));
      else await gravar('grade_curricular', (q) => q.insert({ serie_id: serieId, materia_id: materiaId, ano_letivo: ano, ativa: true }));
      grade.recarregar();
    } catch (e) { toast.erro(e.message); }
    setOcupado(false);
  };
  const criar = async (e) => {
    e.preventDefault();
    if (!nova.nome.trim() || !nova.area) { toast.erro('Informe o nome e a área.'); return; }
    try {
      await gravar('materias', (q) => q.insert({ nome: nova.nome.trim(), area_id: Number(nova.area), ordem: 99, ativa: true }));
      toast.ok('Matéria criada. Marque as séries em que ela entra.'); setNova({ nome: '', area: '' }); base.recarregar();
    } catch (err) { toast.erro(err.message.includes('duplicate') ? 'Já existe uma matéria com esse nome.' : err.message); }
  };
  const renomear = async (mm, nome) => {
    if (!nome.trim() || nome.trim() === mm.nome) return;
    try { await gravar('materias', (q) => q.update({ nome: nome.trim() }).eq('id', mm.id)); base.recarregar(); } catch (err) { toast.erro(err.message); }
  };
  const ativar = async (mm, ativa) => {
    try { await gravar('materias', (q) => q.update({ ativa }).eq('id', mm.id)); base.recarregar(); } catch (err) { toast.erro(err.message); }
  };

  const visiveis = materias.filter((mm) => inativas || mm.ativa || series.some((s) => marcado(s.id, mm.id)));
  const curta = (s) => s.nome.replace(' ano', 'º').replace('ºº', 'º').replace(' série', 'ª EM').replace('ªª', 'ª');

  return (
    <div>
      <form className="form linha" onSubmit={criar}>
        <input placeholder="Nova matéria" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} style={{ flex: 2 }} />
        <select value={nova.area} onChange={(e) => setNova({ ...nova, area: e.target.value })}>
          <option value="">Área…</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <button className="btn primario">Criar matéria</button>
      </form>
      <div className="filtros">
        <SeletorAno anos={anos} ano={ano} setAno={setAno} />
        <label className="check"><input type="checkbox" checked={inativas} onChange={(e) => setInativas(e.target.checked)} /> mostrar matérias inativas</label>
        <small className="cinza">{grade.dados.filter((x) => x.ativa).length} combinações série × matéria em {ano}{ocupado ? ' · salvando…' : ''}</small>
      </div>
      <p className="ajuda">Marque em quais séries cada matéria entra em {ano}. Os diários das turmas abertas são criados ou retirados na hora (diário que já tem avaliações não é apagado). Anos anteriores não mudam.</p>
      <div className="matriz-wrap">
        <table className="tabela matriz">
          <thead>
            <tr><th>Matéria</th>{series.map((s) => <th key={s.id} className="num" title={s.nome}>{curta(s)}</th>)}<th className="num">Ativa</th></tr>
          </thead>
          <tbody>
            {areas.map((a) => {
              const doGrupo = visiveis.filter((mm) => mm.area_id === a.id);
              if (!doGrupo.length) return null;
              return [
                <tr key={`a${a.id}`} className="grupo"><td colSpan={series.length + 2}>{a.nome}</td></tr>,
                ...doGrupo.map((mm) => (
                  <tr key={mm.id} className={mm.ativa ? '' : 'inativo'}>
                    <td><input className="inline" defaultValue={mm.nome} onBlur={(e) => renomear(mm, e.target.value)} /></td>
                    {series.map((s) => (
                      <td key={s.id} className="num">
                        <input type="checkbox" disabled={ocupado || !mm.ativa} checked={marcado(s.id, mm.id)} onChange={(e) => alternar(s.id, mm.id, e.target.checked)} />
                      </td>
                    ))}
                    <td className="num"><input type="checkbox" checked={mm.ativa} onChange={(e) => ativar(mm, e.target.checked)} /></td>
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
      {!grade.dados.length && <p className="ajuda">Ainda não há matriz em {ano}. O administrador pode copiar a estrutura de um ano para o outro em Administração → Ano letivo.</p>}
      <p className="ajuda" style={{ marginTop: 10 }}>Atalho: <a href="#/secretaria/turmas">abrir ou fechar turmas</a>.</p>
    </div>
  );
}
