import { createContext, useContext, useState, useCallback } from 'react';
import { loginAluno, validarSessaoAluno, boletimAluno } from '../lib/api';

const AlunoContext = createContext(null);

const TOKEN_KEY = 'notas_palmares_aluno_token';
const ALUNO_KEY = 'notas_palmares_aluno_data';

export function AlunoProvider({ children }) {
  const [aluno, setAluno] = useState(() => {
    try {
      const saved = sessionStorage.getItem(ALUNO_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  const login = useCallback(async (cpf, nascimento) => {
    setLoading(true);
    try {
      const result = await loginAluno(cpf, nascimento);
      if (result?.token) {
        sessionStorage.setItem(TOKEN_KEY, result.token);
        const data = { id: result.aluno_id, nome: result.nome, token: result.token };
        sessionStorage.setItem(ALUNO_KEY, JSON.stringify(data));
        setAluno(data);
        return data;
      }
      throw new Error('CPF ou data de nascimento inválidos');
    } finally {
      setLoading(false);
    }
  }, []);

  const validar = useCallback(async () => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return false;
    try {
      const result = await validarSessaoAluno(token);
      return !!result?.valido;
    } catch {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(ALUNO_KEY);
      setAluno(null);
      return false;
    }
  }, []);

  const getBoletim = useCallback(
    async (anoLetivo) => {
      if (!aluno?.id) return null;
      return boletimAluno(aluno.id, anoLetivo);
    },
    [aluno]
  );

  const logoutAluno = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ALUNO_KEY);
    setAluno(null);
  }, []);

  return (
    <AlunoContext.Provider
      value={{ aluno, loading, login, validar, getBoletim, logoutAluno }}
    >
      {children}
    </AlunoContext.Provider>
  );
}

export function useAluno() {
  const ctx = useContext(AlunoContext);
  if (!ctx) throw new Error('useAluno deve ser usado dentro de AlunoProvider');
  return ctx;
}
