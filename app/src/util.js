import { useSyncExternalStore } from 'react';

// ---------- Hash routing ----------

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  return h ? h.split('/') : [];
}

let _cached = parseHash();
let _lastHash = location.hash;

function getSnapshot() {
  if (location.hash !== _lastHash) {
    _lastHash = location.hash;
    _cached = parseHash();
  }
  return _cached;
}

function subscribe(cb) {
  const handler = () => {
    // Alterações não salvas: segura a navegação e pergunta o que fazer
    if (guarda.sujo && location.hash !== _lastHash) {
      const destino = location.hash || '#/';
      history.replaceState(null, '', _lastHash || '#/');
      pedirSaida(destino);
      return;
    }
    _lastHash = location.hash;
    _cached = parseHash();
    cb();
  };
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}

export function useRota() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

// ---------- Guarda de saída (alterações não salvas) ----------
// Uma tela com edições pendentes chama definirGuarda(true, salvar). Qualquer mudança de rota
// (menu, links, botão Voltar) fica retida e o App mostra: Salvar e sair / Sair sem salvar / Continuar.
export const guarda = { sujo: false, salvar: null, destino: null, ouvintes: new Set() };

export function definirGuarda(sujo, salvar) {
  guarda.sujo = !!sujo;
  guarda.salvar = sujo ? salvar : null;
}

function pedirSaida(destino) {
  guarda.destino = destino;
  guarda.ouvintes.forEach((f) => f(destino));
}

export function sairSemGuarda(destino) {
  guarda.sujo = false;
  guarda.salvar = null;
  guarda.destino = null;
  location.hash = destino;
}

export function ir(...partes) {
  location.hash = '#/' + partes.join('/');
}

// ---------- Formatadores ----------

const fmtNum = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function media(v) {
  return v == null ? '—' : fmtNum.format(v);
}

export function num(v) {
  return v == null ? '' : String(v).replace('.', ',');
}

export function pct(v) {
  return v == null ? '' : Math.round(v * 100) + '%';
}

export function lerNota(txt) {
  if (txt == null || txt === '' || txt === '—' || txt === '-') return null;
  const n = parseFloat(String(txt).replace(',', '.'));
  return isNaN(n) || n < 0 || n > 100 ? undefined : n;
}

export function mostrarNota(n) {
  return n == null ? '' : num(n);
}

export function dataBR(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('pt-BR');
}

export function dataHoraBR(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR');
}

export function nomeTurma(serie, numero, totalTurmas) {
  const letras = 'ABCDEFGHIJ';
  const sufixo = totalTurmas > 1 ? letras[numero - 1] || numero : '';
  return serie + (sufixo ? ' ' + sufixo : '');
}

// ---------- Blocos de avaliação ----------

export const BLOCOS = {
  B: { nome: 'Prova Bimestral', codigos: ['B1', 'B2', 'B3', 'B4'] },
  C: { nome: 'Contínuas', codigos: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'] },
  R: { nome: 'Recuperação', codigos: ['R1', 'R2', 'R3', 'R4'] },
};

export function corMedia(v) {
  return v != null && v < 50 ? 'abaixo' : 'ok';
}
