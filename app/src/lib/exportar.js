import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { rpc } from './supabase';

// ============================================================
// Exportação: planilha Excel (.xlsx, via ExcelJS carregado só quando usado) e PDF (impressão do navegador)
// ============================================================

export const COR = { verde: 'FF016552', verdeClaro: 'FF00C47D', amarelo: 'FFE6FFBF', azulClaro: 'FFD1E3FF', cinza: 'FFF3F6F4', borda: 'FFD9DFDC', abaixo: 'FFC4471F' };

// Registro de quem exportou (não bloqueia a exportação se falhar)
export function registrarExportacao(tipo, formato, detalhe) {
  rpc('registrar_exportacao', { p_tipo: tipo, p_formato: formato, p_detalhe: detalhe || null }).catch(() => {});
}

// ---------- Formatadores comuns ----------
export const fmtCpf = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (v || ''); };
export const fmtCep = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : (v || ''); };
export const fmtData = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('pt-BR') : '');
export const dataExcel = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T12:00:00') : null);
export const SEXO = { F: 'Feminino', M: 'Masculino', outro: 'Outro' };
export const SITUACAO = { ativo: 'Ativo', transferido: 'Transferido', desistente: 'Desistente', trancado: 'Trancado' };
export const PAPEL = { pai: 'Pai', mae: 'Mãe', outro: 'Outro' };
export const simNao = (b) => (b ? 'Sim' : '');
export const agoraBR = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function enderecoLinha(r) {
  if (!r) return '';
  const rua = [r.logradouro, r.numero].filter(Boolean).join(', ');
  const p1 = [rua, r.complemento].filter(Boolean).join(' – ');
  const cid = [r.cidade, r.uf].filter(Boolean).join('/');
  return [p1, r.bairro, cid, r.cep ? 'CEP ' + fmtCep(r.cep) : ''].filter(Boolean).join(' · ');
}

// Nome de arquivo sem caracteres problemáticos
export const nomeArquivo = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();

// ============================================================
// Excel
// ============================================================
// ExcelJS 4.4.0 (build do navegador) carregado só na hora de exportar, com verificação de integridade (SRI)
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const EXCELJS_SRI = 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';
let _excel = null;
function carregarExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!_excel) {
    _excel = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = EXCELJS_URL;
      s.integrity = EXCELJS_SRI;
      s.crossOrigin = 'anonymous';
      s.onload = () => (window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('biblioteca de planilhas indisponível')));
      s.onerror = () => { _excel = null; s.remove(); reject(new Error('não foi possível carregar a biblioteca de planilhas (verifique a internet)')); };
      document.head.appendChild(s);
    });
  }
  return _excel;
}

export async function novaPlanilha() {
  const ExcelJS = await carregarExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Notas Palmares';
  wb.created = new Date();
  wb._nomesAbas = new Set();
  return wb;
}

// Nome de aba válido e único (máx. 31 caracteres, sem []:*?/\)
export function nomeAba(wb, nome) {
  const base = String(nome || 'Planilha').replace(/[[\]:*?/\\]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Planilha';
  let n = base;
  let i = 2;
  while (wb._nomesAbas.has(n.toLowerCase())) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  wb._nomesAbas.add(n.toLowerCase());
  return n;
}

const borda = () => ({ style: 'thin', color: { argb: COR.borda } });
const bordas = () => ({ top: borda(), left: borda(), bottom: borda(), right: borda() });

// Título (linha 1) e subtítulo (linha 2) no padrão Palmares
export function cabecalhoAba(ws, titulo, subtitulo, ncols) {
  ws.getCell(1, 1).value = titulo;
  ws.getCell(1, 1).font = { name: 'Calibri', size: 14, bold: true, color: { argb: COR.verde } };
  ws.getCell(2, 1).value = subtitulo;
  ws.getCell(2, 1).font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF6B7570' } };
  if (ncols > 1) { ws.mergeCells(1, 1, 1, Math.min(ncols, 12)); ws.mergeCells(2, 1, 2, Math.min(ncols, 12)); }
  ws.getRow(1).height = 22;
}

export function estiloCabecalho(cell) {
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.verde } };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  cell.border = bordas();
}

/**
 * Aba com tabela simples.
 * colunas: [{ titulo, chave | valor(linha), largura, tipo: 'texto'|'num'|'nota'|'data'|'centro' }]
 * opcoes: { titulo, subtitulo, congelarColunas, destacar(linha) -> argb do fundo, cinza(linha) -> bool }
 */
export function abaTabela(wb, nome, colunas, linhas, opcoes = {}) {
  const ws = wb.addWorksheet(nomeAba(wb, nome), { views: [{ state: 'frozen', xSplit: opcoes.congelarColunas || 0, ySplit: 3 }] });
  cabecalhoAba(ws, opcoes.titulo || nome, opcoes.subtitulo || '', colunas.length);
  const cab = ws.getRow(3);
  colunas.forEach((c, i) => {
    const cell = cab.getCell(i + 1);
    cell.value = c.titulo;
    estiloCabecalho(cell);
    ws.getColumn(i + 1).width = c.largura || 14;
  });
  cab.height = 30;
  linhas.forEach((l, li) => {
    const row = ws.getRow(4 + li);
    const cinza = opcoes.cinza?.(l);
    colunas.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      let v = c.valor ? c.valor(l) : l[c.chave];
      if (v === undefined || v === '') v = null;
      if (c.tipo === 'data') { v = dataExcel(v); if (v) cell.numFmt = 'dd/mm/yyyy'; }
      if (c.tipo === 'nota' && v !== null) { v = Number(v); cell.numFmt = '0.0'; }
      cell.value = v;
      cell.border = bordas();
      cell.alignment = { vertical: 'middle', horizontal: ['nota', 'num', 'centro', 'data'].includes(c.tipo) ? 'center' : 'left', wrapText: !!c.quebrar };
      const font = { size: 10 };
      if (c.tipo === 'nota' && v !== null && v < 50) font.color = { argb: COR.abaixo };
      if (c.negrito) font.bold = true;
      if (cinza) font.color = { argb: 'FF9AA29E' };
      cell.font = font;
      const fundo = c.fundo || opcoes.destacar?.(l);
      if (fundo) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fundo } };
    });
  });
  if (linhas.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + linhas.length, column: colunas.length } };
  ws.pageSetup = { orientation: opcoes.paisagem ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  ws.pageSetup.printTitlesRow = '3:3';
  return ws;
}

export async function baixarPlanilha(wb, nome) {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  // sem acentos no nome do arquivo: alguns navegadores trocam o nome por "download"
  a.download = nomeArquivo(nome).replace(/º/g, 'o').replace(/ª/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '') + '.xlsx';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Foto (URL assinada) → JPEG reduzido em base64, para colocar na planilha
export async function fotoBase64(url, max = 240) {
  if (!url) return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const bmp = await createImageBitmap(await resp.blob());
    const esc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * esc);
    c.height = Math.round(bmp.height * esc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return { base64: c.toDataURL('image/jpeg', 0.85), largura: c.width, altura: c.height };
  } catch { return null; }
}

// ============================================================
// PDF — renderiza um componente numa área própria e abre a impressão do navegador
// (o usuário escolhe "Salvar como PDF"). Retrato ou paisagem por relatório.
// ============================================================
export async function imprimirComponente(elemento, { titulo, paisagem = false } = {}) {
  const area = document.createElement('div');
  area.id = 'area-impressao';
  document.body.appendChild(area);
  const estilo = document.createElement('style');
  estilo.textContent = `@media print { @page { size: A4 ${paisagem ? 'landscape' : 'portrait'}; margin: 10mm; } }`;
  document.head.appendChild(estilo);
  const root = createRoot(area);
  flushSync(() => root.render(elemento));
  await esperarImagens(area);
  const tituloAntes = document.title;
  if (titulo) document.title = nomeArquivo(titulo);
  document.body.classList.add('modo-impressao');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
  const limpar = () => {
    document.body.classList.remove('modo-impressao');
    document.title = tituloAntes;
    root.unmount();
    area.remove();
    estilo.remove();
  };
  window.print();
  setTimeout(limpar, 600);
}

function esperarImagens(el, limite = 15000) {
  const imgs = [...el.querySelectorAll('img')].filter((i) => !i.complete);
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map((i) => new Promise((r) => { i.onload = r; i.onerror = r; }))),
    new Promise((r) => setTimeout(r, limite)),
  ]);
}
