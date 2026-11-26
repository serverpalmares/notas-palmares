/**
 * Notas Palmares — Apps Script de Sincronização
 * Colégio Palmares © 2026
 *
 * Configuração centralizada.
 * O script roda como Web App vinculado a uma planilha‑modelo
 * e sincroniza dados entre Google Sheets e Supabase.
 */

// ─── Supabase ────────────────────────────────────────────────
const SUPABASE_URL   = PropertiesService.getScriptProperties().getProperty('SUPABASE_URL');
const SUPABASE_KEY   = PropertiesService.getScriptProperties().getProperty('SUPABASE_SERVICE_KEY');

// ─── Planilha-modelo ─────────────────────────────────────────
const SHEET_ID       = PropertiesService.getScriptProperties().getProperty('SHEET_ID');

// ─── Mapeamento de abas → tabelas ───────────────────────────
const SYNC_MAP = {
  'Alunos':          { table: 'alunos',          key: 'ra',  direction: 'sheet→db' },
  'Matrículas':      { table: 'matriculas',      key: null,  direction: 'sheet→db' },
  'Notas':           { table: 'notas',           key: null,  direction: 'db→sheet' },
  'Frequência':      { table: 'frequencia',      key: null,  direction: 'db→sheet' },
};

// ─── Helpers ─────────────────────────────────────────────────
function supabaseHeaders_() {
  return {
    'apikey':        SUPABASE_KEY,
    'Authorization': 'Bearer ' + SUPABASE_KEY,
    'Content-Type':  'application/json',
    'Prefer':        'return=representation',
  };
}

function supabaseGet_(path) {
  const resp = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'get',
    headers: supabaseHeaders_(),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 400) {
    throw new Error('Supabase GET ' + path + ': ' + resp.getContentText());
  }
  return JSON.parse(resp.getContentText());
}

function supabasePost_(path, payload) {
  const resp = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'post',
    headers: { ...supabaseHeaders_(), 'Prefer': 'return=representation,resolution=merge-duplicates' },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 400) {
    throw new Error('Supabase POST ' + path + ': ' + resp.getContentText());
  }
  return JSON.parse(resp.getContentText());
}

function supabaseRpc_(fn, params) {
  const resp = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'post',
    headers: supabaseHeaders_(),
    payload: JSON.stringify(params || {}),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 400) {
    throw new Error('Supabase RPC ' + fn + ': ' + resp.getContentText());
  }
  const text = resp.getContentText();
  return text ? JSON.parse(text) : null;
}
