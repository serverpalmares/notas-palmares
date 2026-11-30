import { createContext, useContext } from 'react';

// Dados da sessão compartilhados pelas páginas:
// { perfil, pe (perfil efetivo), anoVigente, anos, verComo, somenteLeitura, recarregarPerfil }
export const SessaoCtx = createContext({ anoVigente: new Date().getFullYear(), anos: [] });
export const useSessao = () => useContext(SessaoCtx);

export const NOMES_PERFIL = {
  professor: 'Professor',
  coordenador_serie: 'Coord. de série',
  coordenador_area: 'Coord. de área',
  secretaria: 'Secretaria',
  administrador: 'Administrador',
};

// "T1" + 2 turmas na série → "Turma 1"; série com 1 turma → ''
export function rotuloTurma(serie, turma, turmasNaSerie) {
  const n = String(turma || '').replace(/^T/i, '');
  return turmasNaSerie > 1 ? `${serie} – Turma ${n}` : serie;
}
