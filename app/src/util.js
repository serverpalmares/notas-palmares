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
