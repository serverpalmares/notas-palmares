/**
 * Notas Palmares — Sincronização
 *
 * Funções principais:
 *   importarAlunos()   — Sheets → Supabase (alunos + matrículas)
 *   exportarNotas()    — Supabase → Sheets (notas por bimestre)
 *   exportarFrequencia() — Supabase → Sheets
 *   syncCompleto()     — roda tudo em sequência
 */

// ─── Importar Alunos (Sheet → DB) ──────────────────────────

function importarAlunos() {
  const ss    = SpreadsheetApp.openById(SHEET_ID);
  const sheet = ss.getSheetByName('Alunos');
  if (!sheet) throw new Error('Aba "Alunos" não encontrada.');

  const data    = sheet.getDataRange().getValues();
  const headers = data[0].map(h => h.toString().trim().toLowerCase());
  const rows    = data.slice(1).filter(r => r[0]); // ignora linhas vazias

  const iRA   = headers.indexOf('ra');
  const iNome = headers.indexOf('nome');
  const iCPF  = headers.indexOf('cpf');
  const iNasc = headers.indexOf('nascimento');

  if (iRA < 0 || iNome < 0) throw new Error('Colunas "RA" e "Nome" são obrigatórias na aba Alunos.');

  const alunos = rows.map(r => ({
    ra:         String(r[iRA]).trim(),
    nome:       String(r[iNome]).trim(),
    cpf:        iCPF >= 0  ? formatCPF_(String(r[iCPF]).trim())  : null,
    nascimento: iNasc >= 0 ? formatDate_(r[iNasc])               : null,
  }));

  // Upsert via Supabase (merge-duplicates on ra)
  const batch = 100;
  let importados = 0;
  for (let i = 0; i < alunos.length; i += batch) {
    const chunk = alunos.slice(i, i + batch);
    supabasePost_('alunos?on_conflict=ra', chunk);
    importados += chunk.length;
  }

  Logger.log('Importados ' + importados + ' alunos.');
  return importados;
}

// ─── Importar Matrículas (Sheet → DB) ───────────────────────

function importarMatriculas() {
  const ss    = SpreadsheetApp.openById(SHEET_ID);
  const sheet = ss.getSheetByName('Matrículas');
  if (!sheet) throw new Error('Aba "Matrículas" não encontrada.');

  const data    = sheet.getDataRange().getValues();
  const headers = data[0].map(h => h.toString().trim().toLowerCase());
  const rows    = data.slice(1).filter(r => r[0]);

  const iRA    = headers.indexOf('ra');
  const iTurma = headers.indexOf('turma');
  const iAno   = headers.indexOf('ano_letivo');

  if (iRA < 0 || iTurma < 0) throw new Error('Colunas "RA" e "Turma" obrigatórias na aba Matrículas.');

  // Buscar IDs de alunos e turmas
  const alunosDb = supabaseGet_('alunos?select=id,ra');
  const turmasDb = supabaseGet_('turmas?select=id,nome,series(nome)');

  const raMap    = Object.fromEntries(alunosDb.map(a => [a.ra, a.id]));
  const turmaMap = Object.fromEntries(turmasDb.map(t => [(t.series?.nome || '') + '-' + t.nome, t.id]));

  const matriculas = [];
  for (const r of rows) {
    const ra       = String(r[iRA]).trim();
    const turma    = String(r[iTurma]).trim();
    const anoLetivo = iAno >= 0 ? Number(r[iAno]) : new Date().getFullYear();
    const alunoId  = raMap[ra];
    const turmaId  = turmaMap[turma];

    if (!alunoId) { Logger.log('RA não encontrado: ' + ra); continue; }
    if (!turmaId) { Logger.log('Turma não encontrada: ' + turma); continue; }

    matriculas.push({
      aluno_id:   alunoId,
      turma_id:   turmaId,
      ano_letivo: anoLetivo,
      situacao:   'ativa',
    });
  }

  // Usar RPC para matricular (evita duplicatas, cria diários)
  let count = 0;
  for (const m of matriculas) {
    try {
      supabaseRpc_('matricular_aluno', m);
      count++;
    } catch (e) {
      Logger.log('Erro matrícula ' + JSON.stringify(m) + ': ' + e.message);
    }
  }

  Logger.log('Matriculados ' + count + ' alunos.');
  return count;
}

// ─── Exportar Notas (DB → Sheet) ────────────────────────────

function exportarNotas() {
  const ss    = SpreadsheetApp.openById(SHEET_ID);
  let sheet   = ss.getSheetByName('Notas');
  if (!sheet) sheet = ss.insertSheet('Notas');

  // Buscar notas com joins
  const notas = supabaseGet_(
    'notas?select=id,valor,tipo,diarios(materias(nome),turmas(nome,series(nome))),alunos(nome,ra),bimestres(nome,ordem)&order=bimestres(ordem),alunos(nome)'
  );

  if (notas.length === 0) {
    sheet.clear();
    sheet.getRange(1, 1).setValue('Nenhuma nota lançada.');
    return 0;
  }

  // Header
  const header = ['RA', 'Aluno', 'Série', 'Turma', 'Matéria', 'Bimestre', 'Tipo', 'Nota'];
  sheet.clear();
  sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');

  // Data
  const rows = notas.map(n => [
    n.alunos?.ra        || '',
    n.alunos?.nome      || '',
    n.diarios?.turmas?.series?.nome || '',
    n.diarios?.turmas?.nome         || '',
    n.diarios?.materias?.nome       || '',
    n.bimestres?.nome               || '',
    n.tipo              || '',
    n.valor != null ? n.valor : '',
  ]);

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, header.length).setValues(rows);
  }

  Logger.log('Exportadas ' + rows.length + ' notas.');
  return rows.length;
}

// ─── Exportar Frequência (DB → Sheet) ───────────────────────

function exportarFrequencia() {
  const ss    = SpreadsheetApp.openById(SHEET_ID);
  let sheet   = ss.getSheetByName('Frequência');
  if (!sheet) sheet = ss.insertSheet('Frequência');

  const freq = supabaseGet_(
    'frequencia?select=id,presenca,aulas(data,diarios(materias(nome),turmas(nome,series(nome)))),alunos(nome,ra)&order=aulas(data)'
  );

  if (freq.length === 0) {
    sheet.clear();
    sheet.getRange(1, 1).setValue('Nenhuma frequência registrada.');
    return 0;
  }

  const header = ['RA', 'Aluno', 'Série', 'Turma', 'Matéria', 'Data', 'Presença'];
  sheet.clear();
  sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');

  const rows = freq.map(f => [
    f.alunos?.ra                              || '',
    f.alunos?.nome                            || '',
    f.aulas?.diarios?.turmas?.series?.nome    || '',
    f.aulas?.diarios?.turmas?.nome            || '',
    f.aulas?.diarios?.materias?.nome          || '',
    f.aulas?.data                             || '',
    f.presenca                                || '',
  ]);

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, header.length).setValues(rows);
  }

  Logger.log('Exportadas ' + rows.length + ' linhas de frequência.');
  return rows.length;
}

// ─── Sync completo ──────────────────────────────────────────

function syncCompleto() {
  const log = [];
  try { log.push('Alunos: '      + importarAlunos());      } catch (e) { log.push('Alunos ERRO: '      + e.message); }
  try { log.push('Matrículas: '  + importarMatriculas());  } catch (e) { log.push('Matrículas ERRO: '  + e.message); }
  try { log.push('Notas: '       + exportarNotas());       } catch (e) { log.push('Notas ERRO: '       + e.message); }
  try { log.push('Frequência: '  + exportarFrequencia());  } catch (e) { log.push('Frequência ERRO: '  + e.message); }
  Logger.log('=== SYNC COMPLETO ===\n' + log.join('\n'));
  return log;
}

// ─── Trigger automático (diário, 6h) ────────────────────────

function configurarTrigger() {
  // Remove triggers existentes
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'syncCompleto') ScriptApp.deleteTrigger(t);
  });
  // Cria trigger diário às 6h
  ScriptApp.newTrigger('syncCompleto')
    .timeBased()
    .atHour(6)
    .everyDays(1)
    .create();
  Logger.log('Trigger configurado: syncCompleto às 6h diariamente.');
}

// ─── Utilitários ────────────────────────────────────────────

function formatCPF_(cpf) {
  if (!cpf) return null;
  return cpf.replace(/\D/g, '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}

function formatDate_(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'America/Sao_Paulo', 'yyyy-MM-dd');
  }
  // Tenta parse de string dd/mm/yyyy
  const m = String(val).match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
  if (m) return m[3] + '-' + m[2] + '-' + m[1];
  return String(val);
}
