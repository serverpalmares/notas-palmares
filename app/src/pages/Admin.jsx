import { useMemo, useState } from 'react';
import { rpc, tabela, gravar } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { ir, dataHoraBR, pct } from '../util';
import { useSessao } from '../lib/sessao';

// ============================================================
// Administração — mesmo layout e funções da v0.1, sobre o banco v0.2
// Rotas: #/admin/usuarios · atribuicoes[/email] · periodos · pesos ·
//        ano · importacao · auditoria
// ============================================================

const SECOES = [
  ['usuarios', 'Usuários'], ['atribuicoes', 'Atribuições'], ['periodos', 'Bimestres e prazos'], ['digitacao', 'Digitação'],
  ['pesos', 'Pesos por diário'], ['ano', 'Ano letivo'], ['importacao', 'Importação'], ['auditoria', 'Auditoria'],
];

const PERFIS = [
  ['professor', 'Professor'], ['coordenador_serie', 'Coord. de série'], ['coordenador_area', 'Coord. de área'],
  ['secretaria', 'Secretaria'], ['administrador', 'Administrador'],
];
const nomePerfil = (p) => (PERFIS.find((x) => x[0] === p) || [p, p])[1];

// rpc que devolve {ok:false, erro} vira exceção
async function rpcOk(nome, args) {
  const r = await rpc(nome, args);
  if (r && r.ok === false) throw new Error(r.erro || 'Operação não permitida');
  return r;
}

// "diogo.pimenta@..." → "Diogo Pimenta"
function nomeDoEmail(email) {
  return email.split('@')[0].split(/[._-]+/).filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

const turmaNum = (nome) => String(nome || '').replace(/^T/i, '');

export default function Admin({ params = [], perfil, recarregarPerfil }) {
  const secao = SECOES.some(([k]) => k === params[0]) ? params[0] : 'usuarios';
  return (
    <div className="adm">
      <div className="cabecalho-pagina"><h1>Administração</h1></div>
      <div className="abas-sub">
        {SECOES.map(([k, t]) => <a key={k} href={`#/admin/${k}`} className={secao === k ? 'ativa' : ''}>{t}</a>)}
      </div>
      {secao === 'usuarios' && <Usuarios perfil={perfil} aoMudarPerfil={recarregarPerfil} />}
      {secao === 'atribuicoes' && <Atribuicoes emailUrl={decodeURIComponent(params[1] || '')} />}
      {secao === 'periodos' && <Periodos />}
      {secao === 'digitacao' && <Digitacao />}
      {secao === 'pesos' && <Pesos />}
      {secao === 'ano' && <AnoLetivo />}
      {secao === 'importacao' && <Importacao />}
      {secao === 'auditoria' && <Auditoria />}
    </div>
  );
}

/* ------------------------------ Usuários ------------------------------ */
function Usuarios({ perfil, aoMudarPerfil }) {
  const toast = useToast();
  const u = useDados(() => Promise.all([
    tabela('usuarios', (q) => q.order('nome')),
    tabela('atribuicoes', (q) => q.select('usuario_id')),
    tabela('coord_series', (q) => q.select('usuario_id')),
    tabela('coord_areas', (q) => q.select('usuario_id')),
  ]), []);
  const [novo, setNovo] = useState({ email: '', nome: '', perfil: 'professor' });
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState(false);

  if (u.carregando && !u.dados) return <Carregando />;
  if (u.erro) return <Erro msg={u.erro} />;
  const [usuarios, atr, cs, ca] = u.dados;
  const conta = (lista, id) => lista.filter((x) => x.usuario_id === id).length;

  const adicionar = async (e) => {
    e.preventDefault();
    const emails = novo.email.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!emails.length) return;
    setSalvando(true);
    let ok = 0;
    const falhas = [];
    for (const email of emails) {
      try {
        const nome = emails.length === 1 && novo.nome.trim() ? novo.nome.trim() : nomeDoEmail(email);
        await rpcOk('criar_usuario', { p_nome: nome, p_email: email, p_perfil: novo.perfil });
        ok++;
      } catch (err) { falhas.push(`${email}: ${err.message}`); }
    }
    setSalvando(false);
    if (ok) { toast.ok(`${ok} usuário(s) cadastrado(s).`); setNovo({ email: '', nome: '', perfil: novo.perfil }); u.recarregar(); }
    if (falhas.length) toast.erro(falhas.join(' · '));
  };

  const atualizar = async (x, campos) => {
    const eu = x.id === perfil?.id;
    if (eu && ((campos.perfil && campos.perfil !== 'administrador') || campos.ativo === false)
      && !window.confirm('Você vai remover seu próprio acesso de administrador. Continuar?')) return;
    try {
      await rpcOk('atualizar_usuario', {
        p_id: x.id, p_nome: campos.nome ?? null, p_email: null,
        p_perfil: campos.perfil ?? null, p_ativo: campos.ativo ?? null,
      });
      u.recarregar();
      if (eu) aoMudarPerfil?.();
    } catch (err) { toast.erro(err.message); u.recarregar(); }
  };

  const excluir = async (x) => {
    if (!window.confirm(`Excluir ${x.email} e todas as atribuições dele? (as notas lançadas continuam no histórico)`)) return;
    try {
      const r = await rpcOk('excluir_usuario', { p_id: x.id });
      toast.ok(r.desativado ? 'O usuário tem histórico no sistema: atribuições removidas e acesso desativado.' : 'Usuário excluído.');
      u.recarregar();
    } catch (err) { toast.erro(err.message); }
  };

  const b = busca.toLowerCase();
  const lista = usuarios.filter((x) => !b || `${x.email} ${x.nome || ''}`.toLowerCase().includes(b));

  return (
    <div>
      <form className="form linha" onSubmit={adicionar}>
        <input placeholder="e-mail(s) @colegiopalmares.com.br — vários separados por vírgula" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} style={{ flex: 2 }} />
        <input placeholder="Nome (opcional)" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
        <select value={novo.perfil} onChange={(e) => setNovo({ ...novo, perfil: e.target.value })} title="Perfil">
          {PERFIS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <button className="btn primario" disabled={salvando}>{salvando ? 'Cadastrando…' : 'Cadastrar'}</button>
      </form>
      <div className="filtros"><input type="search" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} /><small className="cinza">{usuarios.length} usuários</small></div>
      <table className="tabela">
        <thead><tr><th>Nome</th><th>E-mail</th><th className="num">Diários</th><th className="num">Coord. séries</th><th className="num">Coord. áreas</th><th>Perfil</th><th>Ativo</th><th></th></tr></thead>
        <tbody>
          {lista.map((x) => (
            <tr key={x.id} className={x.ativo ? '' : 'inativo'}>
              <td><input className="inline" defaultValue={x.nome || ''} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== (x.nome || '') && atualizar(x, { nome: e.target.value.trim() })} /></td>
              <td>{x.email}</td>
              <td className="num">{conta(atr, x.id) || ''}</td>
              <td className="num">{conta(cs, x.id) || ''}</td>
              <td className="num">{conta(ca, x.id) || ''}</td>
              <td>
                <select className="inline" value={x.perfil} onChange={(e) => atualizar(x, { perfil: e.target.value })}>
                  {PERFIS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </td>
              <td><input type="checkbox" checked={x.ativo} onChange={(e) => atualizar(x, { ativo: e.target.checked })} /></td>
              <td className="acoes">
                <button className="btn pequeno" onClick={() => ir('admin', 'atribuicoes', encodeURIComponent(x.email))}>Atribuições</button>
                <button className="btn pequeno perigo" onClick={() => excluir(x)}>Excluir</button>
              </td>
            </tr>
          ))}
          {!lista.length && <tr><td colSpan={8} className="vazio">Nenhum usuário encontrado.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Atribuições ------------------------------ */
export function Atribuicoes({ emailUrl, coordenacao = true, rota = 'admin' }) {
  const toast = useToast();
  const [ano, setAno] = useState(null);
  const base = useDados(() => Promise.all([
    tabela('usuarios', (q) => q.order('nome')),
    tabela('series', (q) => q.order('ordem')),
    tabela('areas', (q) => q.order('ordem')),
    tabela('turmas', (q) => q.select('ano_letivo')),
  ]), []);
  const [usuarios, series, areas, turmasAnos] = base.dados || [[], [], [], []];
  const anos = useMemo(() => {
    const s = [...new Set(turmasAnos.map((t) => t.ano_letivo))].sort((a, b) => b - a);
    return s.length ? s : [new Date().getFullYear()];
  }, [turmasAnos]);
  const anoSel = ano || anos[0];

  const diariosQ = useDados(() => (base.dados ? tabela('diarios', (q) => q
    .select('id, turma_id, turmas(nome, series(id, nome, ordem)), materias(nome, ordem, areas(ordem)), atribuicoes(usuario_id, usuarios(nome, email))')
    .eq('ano_letivo', anoSel).limit(5000)) : Promise.resolve([])), [anoSel, !!base.dados]);

  const email = emailUrl;
  const usuario = usuarios.find((x) => x.email === email);
  const uid = usuario?.id;
  const vinc = useDados(() => (uid ? Promise.all([
    tabela('atribuicoes', (q) => q.select('diario_id').eq('usuario_id', uid)),
    tabela('coord_series', (q) => q.select('serie_id').eq('usuario_id', uid)),
    tabela('coord_areas', (q) => q.select('area_id').eq('usuario_id', uid)),
  ]) : Promise.resolve(null)), [uid]);

  const porTurma = useMemo(() => {
    const diarios = [...(diariosQ.dados || [])].sort((a, b) =>
      (a.turmas?.series?.ordem ?? 999) - (b.turmas?.series?.ordem ?? 999)
      || (a.turmas?.nome || '').localeCompare(b.turmas?.nome || '')
      || (a.materias?.areas?.ordem ?? 999) - (b.materias?.areas?.ordem ?? 999)
      || (a.materias?.ordem ?? 999) - (b.materias?.ordem ?? 999));
    const qtd = {};
    diarios.forEach((d) => { (qtd[d.turmas?.series?.id] ||= new Set()).add(d.turma_id); });
    const g = new Map();
    diarios.forEach((d) => {
      if (!g.has(d.turma_id)) {
        const s = d.turmas?.series;
        const nome = qtd[s?.id]?.size > 1 ? `${s?.nome} – Turma ${turmaNum(d.turmas?.nome)}` : s?.nome;
        g.set(d.turma_id, { id: d.turma_id, nome, itens: [] });
      }
      g.get(d.turma_id).itens.push(d);
    });
    return [...g.values()];
  }, [diariosQ.dados]);

  if (base.carregando && !base.dados) return <Carregando />;
  if (base.erro) return <Erro msg={base.erro} />;

  const [atr, cs, ca] = vinc.dados || [[], [], []];
  const temD = new Set(atr.map((x) => x.diario_id));
  const temS = new Set(cs.map((x) => x.serie_id));
  const temA = new Set(ca.map((x) => x.area_id));

  const recarregar = () => { vinc.recarregar(); diariosQ.recarregar(); };
  const alternar = async (tab, campo, id, marcado) => {
    try {
      if (marcado) await gravar(tab, (t) => t.insert({ usuario_id: uid, [campo]: id }));
      else await gravar(tab, (t) => t.delete().eq('usuario_id', uid).eq(campo, id));
      recarregar();
    } catch (e) { toast.erro(e.message); }
  };
  const alternarTurma = async (itens, marcar) => {
    try {
      const ids = itens.map((d) => d.id).filter((id) => (marcar ? !temD.has(id) : temD.has(id)));
      if (!ids.length) return;
      if (marcar) await gravar('atribuicoes', (t) => t.insert(ids.map((id) => ({ usuario_id: uid, diario_id: id }))));
      else await gravar('atribuicoes', (t) => t.delete().eq('usuario_id', uid).in('diario_id', ids));
      recarregar();
    } catch (e) { toast.erro(e.message); }
  };

  const outros = (d) => (d.atribuicoes || []).filter((a) => a.usuario_id !== uid)
    .map((a) => (a.usuarios?.nome || a.usuarios?.email || '').split(' ')[0]).filter(Boolean);
  const precisaPerfilCoord = usuario && (temS.size || temA.size) && usuario.perfil === 'professor';

  return (
    <div>
      <div className="filtros">
        <select value={email} onChange={(e) => ir(rota, 'atribuicoes', encodeURIComponent(e.target.value))}>
          <option value="">Escolha um usuário…</option>
          {usuarios.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.email}>{x.nome ? `${x.nome} (${x.email})` : x.email}</option>)}
        </select>
        {anos.length > 1 && <select value={anoSel} onChange={(e) => setAno(Number(e.target.value))}>{anos.map((a) => <option key={a}>{a}</option>)}</select>}
      </div>
      {!usuario ? <p className="ajuda">{coordenacao ? 'Escolha um usuário para definir em quais diários ele é professor e o que ele coordena.' : 'Escolha um professor para definir em quais diários ele dá aula.'}</p>
        : (vinc.carregando && !vinc.dados) || (diariosQ.carregando && !diariosQ.dados) ? <Carregando />
        : diariosQ.erro ? <Erro msg={diariosQ.erro} /> : (
        <>
          {coordenacao && precisaPerfilCoord ? <div className="faixa alerta">O perfil de {usuario.nome} ainda é <b>Professor</b>. Para ele ver o Painel e o Mapa da turma, mude o perfil para Coordenador na aba <a href="#/admin/usuarios">Usuários</a>.</div> : null}
          <div className="atrib-layout" style={coordenacao ? undefined : { gridTemplateColumns: '1fr' }}>
            <div>
              <h3>Professor em ({temD.size} diários)</h3>
              {porTurma.map((g) => (
                <div key={g.id} className="atrib-turma">
                  <div className="atrib-turma-nome">
                    {g.nome}
                    <button className="link-pequeno" onClick={() => alternarTurma(g.itens, true)}>todas</button>
                    <button className="link-pequeno" onClick={() => alternarTurma(g.itens, false)}>nenhuma</button>
                  </div>
                  <div className="atrib-itens">
                    {g.itens.map((d) => (
                      <label key={d.id} className={`chip-v1 ${temD.has(d.id) ? 'on' : ''}`}>
                        <input type="checkbox" checked={temD.has(d.id)} onChange={(e) => alternar('atribuicoes', 'diario_id', d.id, e.target.checked)} />
                        {d.materias?.nome}
                        {outros(d).length > 0 && <small> ({outros(d).join(', ')})</small>}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              {!porTurma.length && <p className="ajuda">Nenhum diário cadastrado em {anoSel}.</p>}
            </div>
            {coordenacao && <div>
              <h3>Coordenador de série</h3>
              <p className="ajuda">Vê e corrige todas as matérias das séries marcadas.</p>
              <div className="atrib-itens">
                {series.map((s) => (
                  <label key={s.id} className={`chip-v1 ${temS.has(s.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={temS.has(s.id)} onChange={(e) => alternar('coord_series', 'serie_id', s.id, e.target.checked)} />{s.nome}
                  </label>
                ))}
              </div>
              <h3>Coordenador de área</h3>
              <p className="ajuda">Vê e corrige as matérias da área em todas as séries.</p>
              <div className="atrib-itens">
                {areas.map((a) => (
                  <label key={a.id} className={`chip-v1 ${temA.has(a.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={temA.has(a.id)} onChange={(e) => alternar('coord_areas', 'area_id', a.id, e.target.checked)} />{a.nome}
                  </label>
                ))}
              </div>
            </div>}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------ Bimestres e prazos ------------------------------ */
function Periodos() {
  const toast = useToast();
  const p = useDados(() => tabela('periodos', (q) => q.order('ano_letivo', { ascending: false }).order('bimestre')), []);
  if (p.carregando && !p.dados) return <Carregando />;
  if (p.erro) return <Erro msg={p.erro} />;
  const salvar = async (x, campos) => {
    try { await gravar('periodos', (t) => t.update(campos).eq('id', x.id)); p.recarregar(); } catch (e) { toast.erro(e.message); p.recarregar(); }
  };
  const temPrazo = p.dados.length === 0 || 'prazo_lancamento' in p.dados[0];
  return (
    <div>
      <p className="ajuda">Bimestre <b>fechado</b>: professores, coordenação de área e administração só visualizam; apenas a <b>coordenação de série</b> ainda pode corrigir notas.</p>
      <table className="tabela">
        <thead><tr><th>Ano</th><th>Bimestre</th><th>Início</th><th>Fim</th>{temPrazo && <th>Prazo de lançamento</th>}<th>Fechado</th></tr></thead>
        <tbody>
          {p.dados.map((x) => (
            <tr key={x.id}>
              <td>{x.ano_letivo}</td><td>{x.bimestre}º</td>
              {['inicio', 'fim', ...(temPrazo ? ['prazo_lancamento'] : [])].map((c) => (
                <td key={c}><input type="date" defaultValue={x[c] || ''} onBlur={(e) => (e.target.value || null) !== (x[c] || null) && salvar(x, { [c]: e.target.value || null })} /></td>
              ))}
              <td><label className="check"><input type="checkbox" checked={!x.aberto} onChange={(e) => salvar(x, { aberto: !e.target.checked })} /> {x.aberto ? 'aberto' : 'fechado'}</label></td>
            </tr>
          ))}
          {!p.dados.length && <tr><td colSpan={6} className="vazio">Nenhum bimestre cadastrado.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Digitação (abrir / fechar) ------------------------------ */
function Digitacao() {
  const toast = useToast();
  const [busca, setBusca] = useState('');
  const d = useDados(() => rpcOk('digitacao_painel', {}), []);
  if (d.carregando && !d.dados) return <Carregando />;
  if (d.erro) return <Erro msg={d.erro} />;
  const { geral, professores, ano, final_aberto: finalAberto } = d.dados;
  const chamar = async (nome, args) => {
    try { await rpcOk(nome, args); d.recarregar(); } catch (e) { toast.erro(e.message); d.recarregar(); }
  };
  const alternarGeral = () => {
    if (!window.confirm(`${geral ? 'Fechar' : 'Abrir'} a digitação para TODOS os professores? As exceções por professor são apagadas.`)) return;
    chamar('digitacao_geral', { p_aberta: !geral });
  };
  const b = busca.toLowerCase();
  const lista = professores.filter((p) => !b || `${p.nome} ${p.email}`.toLowerCase().includes(b));
  return (
    <div>
      <div className={`faixa ${geral ? '' : 'alerta'}`}>
        Digitação de notas para os professores: <b>{geral ? 'ABERTA' : 'FECHADA'}</b>{' '}
        <button className={`btn ${geral ? 'perigo' : 'primario'}`} onClick={alternarGeral}>{geral ? 'Fechar para todos' : 'Abrir para todos'}</button>
      </div>
      <p className="ajuda">Vale para os professores. Coordenação e administração seguem as regras do bimestre. Chamada e plano de aula não são afetados. Um bimestre fechado em “Bimestres e prazos” ou já entregue continua fechado.</p>
      <p><label className="check"><input type="checkbox" checked={finalAberto} onChange={(e) => chamar('periodo_final_definir', { p_ano_letivo: ano, p_aberto: e.target.checked })} /> Recuperação final e conselho final de {ano} abertos</label></p>
      <div className="filtros"><input type="search" placeholder="Buscar professor…" value={busca} onChange={(e) => setBusca(e.target.value)} /><small className="cinza">{professores.length} professores com diários em {ano}</small></div>
      <table className="tabela">
        <thead><tr><th>Professor</th><th>E-mail</th><th className="num">Diários</th><th>Digitação</th><th></th></tr></thead>
        <tbody>
          {lista.map((p) => {
            const aberta = p.aberta ?? geral;
            return (
              <tr key={p.id}>
                <td>{p.nome}</td><td>{p.email}</td><td className="num">{p.diarios}</td>
                <td><b className={aberta ? '' : 'texto-alerta'}>{aberta ? 'Aberta' : 'Fechada'}</b>{p.aberta !== null && <small className="cinza"> · exceção</small>}</td>
                <td className="acoes">
                  <button className="btn pequeno" onClick={() => chamar('digitacao_de', { p_usuario_id: p.id, p_aberta: !aberta === geral ? null : !aberta })}>{aberta ? 'Fechar' : 'Abrir'}</button>
                </td>
              </tr>
            );
          })}
          {!lista.length && <tr><td colSpan={5} className="vazio">Nenhum professor encontrado.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Pesos por diário ------------------------------ */
function Pesos() {
  const toast = useToast();
  const [ano, setAno] = useState(null);
  const anosQ = useDados(() => tabela('turmas', (q) => q.select('ano_letivo')), []);
  const anos = useMemo(() => {
    const s = [...new Set((anosQ.dados || []).map((t) => t.ano_letivo))].sort((a, b) => b - a);
    return s.length ? s : [new Date().getFullYear()];
  }, [anosQ.dados]);
  const anoSel = ano || anos[0];
  const d = useDados(() => (anosQ.dados ? tabela('diarios', (q) => q
    .select('id, peso_bimestral, peso_continuas, turma_id, turmas(nome, series(nome, ordem)), materias(nome, ordem, areas(ordem))')
    .eq('ano_letivo', anoSel).limit(5000)) : Promise.resolve([])), [anoSel, !!anosQ.dados]);

  if ((anosQ.carregando && !anosQ.dados) || (d.carregando && !d.dados)) return <Carregando />;
  if (anosQ.erro || d.erro) return <Erro msg={anosQ.erro || d.erro} />;

  const salvar = async (x, pb) => {
    try {
      await gravar('diarios', (t) => t.update({ peso_bimestral: pb, peso_continuas: Math.round((1 - pb) * 100) / 100 }).eq('id', x.id));
      d.recarregar();
    } catch (e) { toast.erro(e.message); }
  };
  const opcoes = [0, 0.3, 0.35, 0.4, 0.5];
  const linhas = [...d.dados].sort((a, b) =>
    (a.turmas?.series?.ordem ?? 999) - (b.turmas?.series?.ordem ?? 999)
    || (a.turmas?.nome || '').localeCompare(b.turmas?.nome || '')
    || (a.materias?.areas?.ordem ?? 999) - (b.materias?.areas?.ordem ?? 999)
    || (a.materias?.ordem ?? 999) - (b.materias?.ordem ?? 999));
  return (
    <div>
      <div className="filtros">{anos.length > 1 && <select value={anoSel} onChange={(e) => setAno(Number(e.target.value))}>{anos.map((a) => <option key={a}>{a}</option>)}</select>}</div>
      <p className="ajuda">Peso da prova bimestral × contínuas em cada diário (vindo das Diretrizes de 2026). Só o administrador altera.</p>
      <table className="tabela">
        <thead><tr><th>Série</th><th>Turma</th><th>Matéria</th><th>Prova bimestral</th><th>Contínuas</th></tr></thead>
        <tbody>
          {linhas.map((x) => (
            <tr key={x.id}>
              <td>{x.turmas?.series?.nome}</td><td>{turmaNum(x.turmas?.nome)}</td><td>{x.materias?.nome}</td>
              <td><select value={Number(x.peso_bimestral)} onChange={(e) => salvar(x, Number(e.target.value))}>
                {[...new Set([...opcoes, Number(x.peso_bimestral)])].sort((a, b) => a - b).map((o) => <option key={o} value={o}>{pct(o)}</option>)}
              </select></td>
              <td>{pct(x.peso_continuas)}</td>
            </tr>
          ))}
          {!linhas.length && <tr><td colSpan={5} className="vazio">Nenhum diário em {anoSel}.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Ano letivo ------------------------------ */
function AnoLetivo() {
  const toast = useToast();
  const { anoVigente, anos, recarregarPerfil } = useSessao();
  const [de, setDe] = useState(anoVigente);
  const [para, setPara] = useState(anoVigente + 1);
  const [copiando, setCopiando] = useState(false);
  const [novoVigente, setNovoVigente] = useState(anoVigente);
  const [salvandoVig, setSalvandoVig] = useState(false);
  const copiar = async () => {
    if (de === para) { toast.erro('Os anos de origem e destino precisam ser diferentes.'); return; }
    if (!window.confirm(`Criar as turmas e diários de ${para} copiando a estrutura de ${de}? (não copia notas nem atribuições)`)) return;
    setCopiando(true);
    try {
      const r = await rpcOk('admin_copiar_estrutura', { p_ano_origem: de, p_ano_destino: para });
      toast.ok(`${r.turmas_copiadas} turmas e ${r.diarios_copiados} diários criados para ${para}.`);
      await recarregarPerfil();
    } catch (e) { toast.erro(e.message); }
    setCopiando(false);
  };
  const definirVigente = async () => {
    if (novoVigente === anoVigente) return;
    if (!window.confirm(`Tornar ${novoVigente} o ano letivo vigente? Todas as telas (Meus diários, Acompanhamento, Mapa…) passam a abrir em ${novoVigente} para todos os usuários.`)) return;
    setSalvandoVig(true);
    try {
      await rpcOk('definir_ano_vigente', { p_ano: novoVigente });
      toast.ok(`Ano letivo vigente: ${novoVigente}`);
      await recarregarPerfil();
    } catch (e) { toast.erro(e.message); }
    setSalvandoVig(false);
  };
  return (
    <>
      <div className="cartao-form">
        <h3>Ano letivo vigente</h3>
        <p className="ajuda">É o ano em que todas as telas abrem para todos os usuários (hoje: <b>{anoVigente}</b>). Troque somente na virada do ano, depois de preparar as turmas e atribuições do ano novo.</p>
        <div className="form linha">
          <label>Ano<select value={novoVigente} onChange={(e) => setNovoVigente(Number(e.target.value))}>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select></label>
          <button className="btn primario" onClick={definirVigente} disabled={salvandoVig || novoVigente === anoVigente}>
            {salvandoVig ? 'Salvando…' : 'Tornar vigente'}
          </button>
        </div>
      </div>
      <div className="cartao-form">
        <h3>Preparar novo ano letivo</h3>
        <p className="ajuda">Copia séries/turmas, matérias e pesos de um ano para o outro. Depois, cadastre as atribuições dos professores.</p>
        <div className="form linha">
          <label>De<input type="number" value={de} onChange={(e) => setDe(Number(e.target.value))} /></label>
          <label>Para<input type="number" value={para} onChange={(e) => setPara(Number(e.target.value))} /></label>
          <button className="btn primario" onClick={copiar} disabled={copiando}>{copiando ? 'Copiando…' : 'Copiar estrutura'}</button>
        </div>
      </div>
    </>
  );
}

/* ------------------------------ Importação ------------------------------ */
function Importacao() {
  const r = useDados(async () => {
    const imp = await tabela('importacoes', (q) => q.order('created_at', { ascending: false }).limit(500));
    const ids = [...new Set(imp.map((x) => x.detalhes?.diario_id).filter(Boolean))];
    const diarios = ids.length
      ? await tabela('diarios', (q) => q.select('id, turmas(nome, series(nome)), materias(nome)').in('id', ids))
      : [];
    return { imp, diarios: Object.fromEntries(diarios.map((d) => [d.id, d])) };
  }, []);
  if (r.carregando && !r.dados) return <Carregando />;
  if (r.erro) return <Erro msg={r.erro} />;
  const { imp, diarios } = r.dados;
  const nErros = (x) => (Array.isArray(x.erros) ? x.erros.length : x.erros ? 1 : 0);
  // última importação de cada diário × bimestre (reimportações substituem as anteriores)
  const vistos = new Set();
  const ultimas = imp.filter((x) => {
    if (!x.detalhes?.diario_id) return true;
    const k = `${x.tipo}|${x.detalhes.diario_id}|${x.detalhes.bimestre ?? ''}`;
    if (vistos.has(k)) return false;
    vistos.add(k); return true;
  });
  const qtdDiarios = new Set(ultimas.map((x) => x.detalhes?.diario_id).filter(Boolean)).size;
  const importados = ultimas.reduce((s, x) => s + (x.importados || 0), 0);
  const rejeitados = ultimas.reduce((s, x) => s + (x.rejeitados || 0), 0);
  const comErro = ultimas.filter((x) => nErros(x)).length;
  const nomeDiario = (id) => {
    const d = diarios[id];
    if (!d) return id ? `#${id}` : '';
    return `${d.turmas?.series?.nome} ${d.turmas?.nome || ''} – ${d.materias?.nome}`;
  };
  const textoErros = (x) => (Array.isArray(x.erros) ? x.erros : x.erros ? [x.erros] : [])
    .map((e) => (typeof e === 'string' ? e : JSON.stringify(e)));
  return (
    <div>
      <p className="ajuda">Registro das cópias feitas pelo Apps Script. As planilhas originais são apenas lidas.</p>
      {ultimas.length > 0 && (
        <div className="indicadores">
          <div className="indicador"><div className="ind-valor">{qtdDiarios}</div><div className="ind-rotulo">Diários importados</div></div>
          <div className="indicador"><div className="ind-valor">{importados.toLocaleString('pt-BR')}</div><div className="ind-rotulo">Notas importadas</div></div>
          <div className={`indicador ${rejeitados ? 'alerta' : ''}`}><div className="ind-valor">{rejeitados}</div><div className="ind-rotulo">Rejeitadas</div></div>
          <div className={`indicador ${comErro ? 'alerta' : ''}`}><div className="ind-valor">{comErro}</div><div className="ind-rotulo">Erros</div></div>
        </div>
      )}
      <table className="tabela">
        <thead><tr><th>Quando</th><th>Tipo</th><th>Diário</th><th className="num">Bimestre</th><th className="num">Total</th><th className="num">Importados</th><th className="num">Rejeitados</th><th>Avisos / erro</th></tr></thead>
        <tbody>
          {[...ultimas].sort((a, b) => nErros(b) - nErros(a) || (b.rejeitados || 0) - (a.rejeitados || 0) || (b.created_at > a.created_at ? 1 : -1)).map((x) => (
            <tr key={x.id}>
              <td>{dataHoraBR(x.created_at)}</td><td>{x.tipo}</td>
              <td>{nomeDiario(x.detalhes?.diario_id)}</td>
              <td className="num">{x.detalhes?.bimestre ? `${x.detalhes.bimestre}º` : ''}</td>
              <td className="num">{x.total ?? ''}</td><td className="num">{x.importados ?? ''}</td>
              <td className={`num ${x.rejeitados ? 'abaixo' : ''}`}>{x.rejeitados || ''}</td>
              <td><small>{nErros(x) ? <b className="abaixo" title={textoErros(x).join('\n')}>ERRO: {textoErros(x).slice(0, 2).join(' · ')}{nErros(x) > 2 ? ` (+${nErros(x) - 2})` : ''}</b> : ''}</small></td>
            </tr>
          ))}
          {!imp.length && <tr><td colSpan={8} className="vazio">Nenhuma importação registrada ainda.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ Auditoria ------------------------------ */
const TABELAS_AUDITADAS = ['notas', 'ajustes', 'avaliacoes', 'pacotes', 'matriculas', 'frequencia', 'usuarios', 'atribuicoes', 'coord_series', 'coord_areas', 'periodos', 'diarios', 'ver_como'];

function Auditoria() {
  const [filtro, setFiltro] = useState('');
  const a = useDados(() => tabela('auditoria', (q) => {
    let r = q.select('*, usuarios(nome, email)').order('created_at', { ascending: false }).limit(300);
    if (filtro) r = r.eq('tabela', filtro);
    return r;
  }), [filtro]);
  return (
    <div>
      <div className="filtros">
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todas as alterações</option>
          {TABELAS_AUDITADAS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <small className="cinza">últimas 300</small>
      </div>
      {a.carregando && !a.dados ? <Carregando /> : a.erro ? <Erro msg={a.erro} /> : (
        <table className="tabela auditoria">
          <thead><tr><th>Quando</th><th>Usuário</th><th>Tabela</th><th>Operação</th><th>Chave</th><th>Antes → Depois</th></tr></thead>
          <tbody>
            {a.dados.map((x) => (
              <tr key={x.id}>
                <td>{dataHoraBR(x.created_at)}</td>
                <td>{x.usuarios?.email || ''}</td>
                <td>{x.tabela}</td><td>{x.operacao}</td>
                <td><code>{x.registro_id}</code></td>
                <td><code>{resumo(x.dados_antes, x.dados_depois)}</code></td>
              </tr>
            ))}
            {!a.dados.length && <tr><td colSpan={6} className="vazio">Nenhuma alteração registrada{filtro ? ` em ${filtro}` : ''}.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}

function resumo(antes, depois) {
  if (!antes) return JSON.stringify(depois)?.slice(0, 160);
  if (!depois) return 'excluído: ' + JSON.stringify(antes).slice(0, 140);
  const mud = Object.keys(depois).filter((k) => !/updated_at|created_at|atualizado_em|criado_em/.test(k) && JSON.stringify(antes[k]) !== JSON.stringify(depois[k]));
  return mud.map((k) => `${k}: ${JSON.stringify(antes[k])} → ${JSON.stringify(depois[k])}`).join('; ');
}

