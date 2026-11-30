import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import { supabase, rpc } from './lib/supabase';
import { useRota, guarda, sairSemGuarda } from './util';
import { Carregando, Modal, useToast } from './ui';
import { SessaoCtx, NOMES_PERFIL } from './lib/sessao';
import Inicio from './pages/Inicio';
import TodosDiarios from './pages/TodosDiarios';
import Turma from './pages/Turma';
import Diario from './pages/Diario';
import Acompanhamento from './pages/Acompanhamento';
import MapaTurma from './pages/MapaTurma';
import Aluno from './pages/Aluno';
import Admin from './pages/Admin';
import Secretaria from './pages/Secretaria';
import Aulas from './pages/Aulas';

// ============================================================
// App
// ============================================================

export default function App() {
  const [sessao, setSessao] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [carregando, setCarregando] = useState(true);

  const carregarPerfil = useCallback(async () => {
    try {
      const p = await rpc('meu_perfil');
      setPerfil(p);
    } catch (e) {
      console.error('Perfil:', e);
      setPerfil(null);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSessao(s);
      if (s) carregarPerfil().finally(() => setCarregando(false));
      else setCarregando(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_ev, s) => {
      setSessao(s);
      if (s) carregarPerfil();
      else { setPerfil(null); setCarregando(false); }
    });
    return () => subscription.unsubscribe();
  }, [carregarPerfil]);

  if (carregando) return <Carregando msg="Iniciando..." />;
  if (!sessao) return <Login />;
  if (!perfil) return <Carregando msg="Carregando perfil..." />;

  return <AppLogado perfil={perfil} recarregarPerfil={carregarPerfil} />;
}

// ============================================================
// Login
// ============================================================

function Login() {
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  async function entrar() {
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/notas-palmares/',
          queryParams: { hd: 'colegiopalmares.com.br' },
        },
      });
      if (error) throw error;
    } catch (e) {
      toast.erro('Erro no login: ' + e.message);
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <h1>Notas Palmares</h1>
      <p>Sistema de gestão de notas do Colégio Palmares</p>
      <button className="btn-login" onClick={entrar} disabled={loading}>
        <svg width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
        {loading ? 'Entrando...' : 'Entrar com Google'}
      </button>
    </div>
  );
}

// ============================================================
// AppLogado — shell com nav horizontal
// ============================================================

function AppLogado({ perfil, recarregarPerfil }) {
  const rota = useRota();
  const [pagina, ...params] = rota;

  // Perfil efetivo: o do "Ver como" (quando ativo) ou o próprio
  const verComo = perfil?.ver_como || null;
  const pe = verComo ? verComo.perfil : perfil?.perfil;
  const isAdmin = pe === 'administrador';
  const isSecretaria = pe === 'secretaria';
  const isCoord = pe === 'coordenador_serie' || pe === 'coordenador_area';
  const isRealAdmin = perfil?.perfil === 'administrador';

  const sessao = useMemo(() => ({
    perfil, pe, verComo, somenteLeitura: !!verComo,
    anoVigente: perfil?.ano_vigente || new Date().getFullYear(),
    anos: perfil?.anos?.length ? perfil.anos : [perfil?.ano_vigente || new Date().getFullYear()],
    isAdmin, isSecretaria, isCoord, recarregarPerfil,
  }), [perfil, pe, verComo, isAdmin, isSecretaria, isCoord, recarregarPerfil]);

  // Secretaria não tem diários: a página inicial dela é a Secretaria
  const paginaEf = !pagina && isSecretaria ? 'secretaria' : pagina;

  const menu = [
    !isSecretaria && ['', 'Meus diários'],
    (isAdmin || isCoord) && ['todos', 'Todos os diários'],
    (isAdmin || isCoord) && ['acompanhamento', 'Acompanhamento'],
    (isAdmin || isCoord) && ['mapa', 'Mapa da turma'],
    (isAdmin || isSecretaria) && ['secretaria', 'Secretaria'],
    isAdmin && ['admin', 'Administração'],
  ].filter(Boolean);
  const ativo = (k) => (paginaEf || '') === k
    || (k === '' && ['turma', 'diario', 'aulas'].includes(paginaEf))
    || (k === 'acompanhamento' && paginaEf === 'painel');

  return (
    <SessaoCtx.Provider value={sessao}>
      <header className="topo">
        <span className="topo-logo">Notas Palmares</span>
        <nav>
          {menu.map(([k, t]) => <a key={k} href={`#/${k}`} className={ativo(k) ? 'ativo' : ''}>{t}</a>)}
        </nav>
        <div className="topo-direita">
          <span className="topo-ano" title="Ano letivo vigente">{sessao.anoVigente}</span>
          {isRealAdmin && !verComo && <VerComoBotao recarregarPerfil={recarregarPerfil} />}
          <span className="topo-nome">{perfil?.nome || perfil?.email}</span>
          <button className="topo-sair" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </header>
      {verComo && <FaixaVerComo verComo={verComo} recarregarPerfil={recarregarPerfil} />}
      <ModalSaida />
      <div className="conteudo" key={verComo?.usuario_id || 'eu'}>
        <Pagina pagina={paginaEf} params={params} perfil={perfil} pe={pe} isAdmin={isAdmin}
                isSecretaria={isSecretaria} isRealAdmin={isRealAdmin} recarregarPerfil={recarregarPerfil} />
      </div>
    </SessaoCtx.Provider>
  );
}

// ============================================================
// "Ver como" — escolhe um usuário e vê o sistema como ele, só leitura
// ============================================================

function VerComoBotao({ recarregarPerfil }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('');

  async function abrir() {
    setAberto(true);
    if (!lista) {
      try { setLista(await rpc('ver_como_opcoes')); } catch (e) { toast.erro(e.message); }
    }
  }

  async function escolher(u) {
    try {
      const r = await rpc('ativar_ver_como', { p_usuario_alvo_id: u.id });
      if (r?.ok === false) throw new Error(r.erro);
      setAberto(false);
      location.hash = '#/';
      await recarregarPerfil();
    } catch (e) { toast.erro(e.message); }
  }

  const termo = busca.trim().toLowerCase();
  const visiveis = (lista || []).filter((u) => (!filtro || u.perfil === filtro)
    && (!termo || `${u.nome} ${u.email}`.toLowerCase().includes(termo)));

  return (
    <>
      <button className="topo-vercomo" onClick={abrir}>Ver como…</button>
      <Modal aberto={aberto} fechar={() => setAberto(false)} titulo="Ver o sistema como outro usuário">
        <p className="ajuda-vc">Você verá exatamente o que a pessoa vê ao entrar (menus, turmas e diários), em <b>somente leitura</b>.</p>
        <div className="vc-filtros">
          <input autoFocus placeholder="Buscar nome ou e-mail…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todos os perfis</option>
            {Object.entries(NOMES_PERFIL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        <div className="vc-lista">
          {!lista && <div className="cinza">Carregando…</div>}
          {lista && !visiveis.length && <div className="cinza">Ninguém encontrado.</div>}
          {visiveis.map((u) => (
            <button key={u.id} className="vc-item" onClick={() => escolher(u)}>
              <span><b>{u.nome}</b><small>{u.email}</small></span>
              <span className={`perfil-tag p-${u.perfil}`}>{NOMES_PERFIL[u.perfil] || u.perfil}</span>
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
}

function FaixaVerComo({ verComo, recarregarPerfil }) {
  const toast = useToast();
  async function sair() {
    try { await rpc('desativar_ver_como'); location.hash = '#/'; await recarregarPerfil(); }
    catch (e) { toast.erro(e.message); }
  }
  return (
    <div className="faixa-vercomo">
      <span><Eye size={16} style={{ verticalAlign: '-3px' }} /> Vendo como <b>{verComo.nome}</b> ({NOMES_PERFIL[verComo.perfil] || verComo.perfil}) — <b>somente leitura</b>: nada pode ser alterado neste modo.</span>
      <button onClick={sair}>Sair do “Ver como”</button>
    </div>
  );
}

// ============================================================
// Aviso ao sair com alterações não salvas
// ============================================================

function ModalSaida() {
  const toast = useToast();
  const [destino, setDestino] = useState(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    const f = (d) => setDestino(d);
    guarda.ouvintes.add(f);
    return () => guarda.ouvintes.delete(f);
  }, []);
  if (!destino) return null;

  const fechar = () => setDestino(null);
  async function salvarESair() {
    if (!guarda.salvar) { sairSemGuarda(destino); setDestino(null); return; }
    setSalvando(true);
    try {
      await guarda.salvar();
      await new Promise((r) => setTimeout(r, 80));
      if (guarda.sujo) {
        toast.erro('Nem tudo foi salvo. Confira as células destacadas antes de sair.');
        setDestino(null);
      } else {
        sairSemGuarda(destino);
        setDestino(null);
      }
    } catch (e) { toast.erro(e.message); }
    setSalvando(false);
  }

  return (
    <Modal aberto fechar={fechar} titulo="Há alterações não salvas">
      <p style={{ marginBottom: 16 }}>Você fez alterações que ainda não foram salvas. O que deseja fazer?</p>
      <div className="saida-botoes">
        <button className="btn btn-primario" onClick={salvarESair} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar e sair'}</button>
        <button className="btn btn-perigo" onClick={() => { sairSemGuarda(destino); setDestino(null); }} disabled={salvando}>Sair sem salvar</button>
        <button className="btn btn-secundario" onClick={fechar} disabled={salvando}>Continuar editando</button>
      </div>
    </Modal>
  );
}

// ============================================================
// Roteador
// ============================================================

function Pagina({ pagina, params, ...rest }) {
  switch (pagina) {
    case 'turma':
      return <Turma diarioId={params[0]} />;
    case 'diario':
      return <Diario diarioId={params[0]} bimestreInicial={params[1]} {...rest} />;
    case 'todos':
      return <TodosDiarios />;
    case 'aluno':
      return <Aluno matriculaId={params[0]} aba={params[1]} />;
    case 'acompanhamento':
    case 'painel':
      return <Acompanhamento />;
    case 'mapa':
      return <MapaTurma />;
    case 'admin':
      return <Admin params={params} {...rest} />;
    case 'secretaria':
      return <Secretaria params={params} {...rest} />;
    case 'aulas':
      return <Aulas diarioId={params[0]} modo={params[1]} bim={params[2]} />;
    default:
      return <Inicio />;
  }
}
