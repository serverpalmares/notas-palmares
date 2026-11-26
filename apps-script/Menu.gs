/**
 * Notas Palmares — Menu e UI
 *
 * Adiciona menu personalizado à planilha‑modelo
 * para executar sincronizações manualmente.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🌴 Notas Palmares')
    .addItem('Importar Alunos',         'importarAlunos')
    .addItem('Importar Matrículas',     'importarMatriculas')
    .addSeparator()
    .addItem('Exportar Notas',          'exportarNotas')
    .addItem('Exportar Frequência',     'exportarFrequencia')
    .addSeparator()
    .addItem('Sync Completo',           'syncCompleto')
    .addItem('Configurar Trigger Diário', 'configurarTrigger')
    .addToUi();
}

function onInstall(e) {
  onOpen(e);
}
