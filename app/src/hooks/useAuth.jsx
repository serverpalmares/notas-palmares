import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { meuPerfil } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [loading, setLoading] = useState(true);

  const carregarPerfil = useCallback(async () => {
    try {
      const p = await meuPerfil();
      setPerfil(p);
    } catch (err) {
      console.error('Erro ao carregar perfil:', err);
      setPerfil(null);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s) carregarPerfil().finally(() => setLoading(false));
      else setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s) carregarPerfil();
      else setPerfil(null);
    });

    return () => subscription.unsubscribe();
  }, [carregarPerfil]);

  const loginGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + '/notas-palmares/',
        queryParams: { hd: 'colegiopalmares.com.br' },
      },
    });
    if (error) throw error;
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setPerfil(null);
    setSession(null);
  };

  // Perfil efetivo: se ver_como está ativo, usa o perfil emulado
  const perfilEfetivo = perfil?.ver_como ? perfil.ver_como.perfil : perfil?.perfil;
  const isRealAdmin = perfil?.perfil === 'administrador';

  const isAdmin = perfilEfetivo === 'administrador';
  const isSecretaria = perfilEfetivo === 'secretaria';
  const isProfessor = perfilEfetivo === 'professor';
  const isCoordSerie = perfilEfetivo === 'coordenador_serie';
  const isCoordArea = perfilEfetivo === 'coordenador_area';
  const isStaff = !!session && !!perfil;
  const canManage = isAdmin || isSecretaria;

  return (
    <AuthContext.Provider
      value={{
        session,
        perfil,
        loading,
        loginGoogle,
        logout,
        isAdmin,
        isRealAdmin,
        isSecretaria,
        isProfessor,
        isCoordSerie,
        isCoordArea,
        isStaff,
        canManage,
        recarregarPerfil: carregarPerfil,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
