import { useCallback, useEffect, useState } from 'react';
import { supabase, rpc, tabela } from './lib/supabase';
import { useRota, ir } from './util';
import { Carregando, useToast } from './ui';
import Inicio from './pages/Inicio';
import Diario from './pages/Diario';
import Painel from './pages/Painel';
import MapaTurma from './pages/MapaTurma';
import Admin from './pages/Admin';
import Secretaria from './pages/Secretaria';
import DiarioClasse from './pages/DiarioClasse';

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

  return (
    <AppLogado
      perfil={perfil}
      recarregarPerfil={carregarPerfil}
      sessao={sessao}
    />
  );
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

function AppLogado({ perfil, recarregarPerfil, sessao }) {
  const rota = useRota();
  const [pagina, ...params] = rota;

  // Perfil efetivo (ver_como)
  const verComo = perfil?.ver_como;
  const pe = verComo ? verComo.perfil : perfil?.perfil;
  const isAdmin = pe === 'administrador';
  const isSecretaria = pe === 'secretaria';
  const isCoord = pe === 'coordenador_serie' || pe === 'coordenador_area';
  const isRealAdmin = perfil?.perfil === 'administrador';
  const canManage = isAdmin || isSecretaria;

  async function sair() {
    await supabase.auth.signOut();
  }

  function navClass(pag) {
    return pagina === pag || (!pagina && pag === '') ? 'ativo' : '';
  }

  return (
    <>
      <Topo
        perfil={perfil}
        isAdmin={isAdmin}
        isSecretaria={isSecretaria}
        isCoord={isCoord}
        isRealAdmin={isRealAdmin}
        canManage={canManage}
        verComo={verComo}
        recarregarPerfil={recarregarPerfil}
        sair={sair}
        navClass={navClass}
      />
      <div className="conteudo">
        <Pagina
          pagina={pagina}
          params={params}
          perfil={perfil}
          pe={pe}
          isAdmin={isAdmin}
          isSecretaria={isSecretaria}
          canManage={canManage}
          isRealAdmin={isRealAdmin}
          recarregarPerfil={recarregarPerfil}
        />
      </div>
    </>
  );
}

// ============================================================
// Topo — barra horizontal
// ============================================================

function Topo({ perfil, isAdmin, isSecretaria, isCoord, isRealAdmin, canManage, verComo, recarregarPerfil, sair, navClass }) {
  return (
    <header className="topo">
      <span className="topo-logo">Notas Palmares</span>
      <nav>
        <a href="#/" className={navClass('')}>Meus diários</a>
        {(isAdmin || isCoord) && <a href="#/painel" className={navClass('painel')}>Painel</a>}
        {(isAdmin || isCoord) && <a href="#/mapa" className={navClass('mapa')}>Mapa da turma</a>}
        {canManage && <a href="#/secretaria" className={navClass('secretaria')}>Secretaria</a>}
        {isAdmin && <a href="#/admin" className={navClass('admin')}>Administração</a>}
        <a href="#/aulas" className={navClass('aulas')}>Diário de classe</a>
      </nav>
      <div className="topo-direita">
        {isRealAdmin && (
          <VerComo
            perfil={perfil}
            verComo={verComo}
            recarregarPerfil={recarregarPerfil}
          />
        )}
        <span className="topo-nome">{perfil?.nome || perfil?.email}</span>
        <button className="topo-sair" onClick={sair}>Sair</button>
      </div>
    </header>
  );
}

// ============================================================
// VerComo
// ============================================================

function VerComo({ perfil, verComo, recarregarPerfil }) {
  const [opcoes, setOpcoes] = useState(null);
  const toast = useToast();

  async function carregar() {
    if (opcoes) return;
    try {
      const lista = await tabela('usuarios', (q) =>
        q.select('id, nome, email, perfil').eq('ativo', true).order('nome')
      );
      setOpcoes(lista.filter((u) => u.id !== perfil?.id));
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    }
  }

  async function iniciar(uid) {
    if (!uid) return;
    try {
      await rpc('ativar_ver_como', { p_usuario_alvo_id: uid });
      await recarregarPerfil();
      toast.ok('Ver como ativado');
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    }
  }

  async function parar() {
    try {
      await rpc('desativar_ver_como');
      await recarregarPerfil();
      toast.ok('Voltou ao perfil normal');
    } catch (e) {
      toast.erro('Erro: ' + e.message);
    }
  }

  if (verComo) {
    return (
      <div className="ver-como-ativo">
        <span>Vendo como: {verComo.nome}</span>
        <button onClick={parar}>&times;</button>
      </div>
    );
  }

  return (
    <div className="ver-como">
      <select
        defaultValue=""
        onFocus={carregar}
        onChange={(e) => iniciar(e.target.value)}
      >
        <option value="">Ver como...</option>
        {opcoes?.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nome} ({u.perfil})
          </option>
        ))}
      </select>
    </div>
  );
}

// ============================================================
// Roteador
// ============================================================

function Pagina({ pagina, params, ...rest }) {
  switch (pagina) {
    case 'diario':
      return <Diario diarioId={params[0]} bimestreInicial={params[1]} {...rest} />;
    case 'painel':
      return <Painel {...rest} />;
    case 'mapa':
      return <MapaTurma {...rest} />;
    case 'admin':
      return <Admin params={params} {...rest} />;
    case 'secretaria':
      return <Secretaria params={params} {...rest} />;
    case 'aulas':
      return <DiarioClasse diarioId={params[0]} {...rest} />;
    default:
      return <Inicio {...rest} />;
  }
}
