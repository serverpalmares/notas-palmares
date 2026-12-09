import { useEffect, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { rpc, tabela } from '../lib/supabase';
import { useDados, useToast, Carregando, Erro } from '../ui';
import { dataHoraBR } from '../util';
import { NOMES_PERFIL } from '../lib/sessao';
import { novaPlanilha, baixarPlanilha, registrarExportacao, cabecalhoAba, estiloCabecalho, nomeAba } from '../lib/exportar';

// ============================================================
// Administração → Auditoria (09/12/2026)
// Filtros: período, usuário, o que mudou, operação e palavra-chave.
// A tela mostra os 300 mais recentes; "Exportar planilha" leva todos os
// registros do filtro (até 50.000) para um .xlsx legível.
// Banco: auditoria_consultar / auditoria_linhas (migration 2600).
// ============================================================

export const TABELAS = [
  ['notas', 'Notas'], ['ajustes', 'Ajustes (recuperação, conselho, bônus)'], ['avaliacoes', 'Avaliações'],
  ['pacotes', 'Pacotes'], ['frequencia', 'Frequência'], ['registro_aula', 'Registro de aula'],
  ['matriculas', 'Matrículas'], ['alunos', 'Alunos'], ['alunos_dados', 'Cadastro do aluno'], ['responsaveis', 'Responsáveis'],
  ['usuarios', 'Usuários'], ['atribuicoes', 'Atribuições'], ['coord_series', 'Coord. de série'], ['coord_areas', 'Coord. de área'],
  ['periodos', 'Bimestres e prazos'], ['diarios', 'Diários (pesos)'], ['quadro_aulas', 'Horários'],
  ['calendario_letivo', 'Calendário'], ['configuracao', 'Configuração'], ['ver_como', 'Ver como'],
];
const nomeTabela = (t) => (TABELAS.find((x) => x[0] === t) || [t, t])[1];
const OPERACOES = { INSERT: 'Inclusão', UPDATE: 'Alteração', DELETE: 'Exclusão' };

const LIMITE_EXPORTACAO = 50000;
const LOTE = 2000;

// ---------- datas ----------
const isoLocal = (d) => d.toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso do navegador
const hoje = () => isoLocal(new Date());
const diasAtras = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoLocal(d); };
const dataCurta = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
// Excel guarda data/hora sem fuso: manda o horário "de parede" do navegador
const dataHoraExcel = (iso) => { if (!iso) return null; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000); };

// ---------- tradução dos campos ----------
const IGNORAR = /^(id|created_at|updated_at|atualizado_em|atualizado_por|criado_em|foto_em)$/;
const ROTULOS = {
  valor: 'Valor', nao_avaliado: 'Não avaliado', nome: 'Nome', data: 'Data', peso: 'Peso', ordem: 'Ordem',
  bimestre: 'Bimestre', percentual: 'Percentual', descricao: 'Descrição', codigo: 'Código', bloco: 'Bloco',
  aberto: 'Aberto', prazo_lancamento: 'Prazo de lançamento', inicio: 'Início', fim: 'Fim', perfil: 'Perfil',
  ativo: 'Ativo', email: 'E-mail', situacao: 'Situação', data_situacao: 'Data da situação', numero: 'Nº chamada',
  presenca: 'Presença', observacao: 'Observação', conteudo: 'Conteúdo', conteudo_previsto: 'Conteúdo previsto',
  atividades: 'Atividades', tarefa: 'Tarefa', observacoes: 'Observações', justificativa: 'Justificativa', tipo: 'Tipo',
  peso_bimestral: 'Peso bimestral', peso_continuas: 'Peso contínuas', digitacao_aberta: 'Digitação aberta',
  ano_vigente: 'Ano vigente', ano_letivo: 'Ano letivo', perfil_alvo: 'Perfil simulado', nascimento: 'Nascimento',
  telefone: 'Telefone', telefone2: 'Telefone 2', celular: 'Celular', parentesco: 'Parentesco', papel: 'Papel',
  dia_semana: 'Dia da semana', horario: 'Horário', horario_de: 'Horário de', foto_path: 'Foto',
};
const rotulo = (k) => ROTULOS[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ');

function fmt(k, v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (typeof v === 'number') return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (typeof v === 'object') return JSON.stringify(v);
  if ((k === 'perfil' || k === 'perfil_alvo') && NOMES_PERFIL?.[v]) return NOMES_PERFIL[v];
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dataCurta(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return dataHoraBR(v);
  return String(v);
}

function resumoRegistro(r) {
  if (!r) return '';
  return Object.entries(r)
    .filter(([k, v]) => !IGNORAR.test(k) && !/_id$/.test(k) && v !== null && v !== '')
    .map(([k, v]) => `${rotulo(k)}: ${fmt(k, v)}`).join('; ');
}

// Lista de { campo, antes, depois } de um registro da auditoria
export function alteracoes(x) {
  const a = x.antes;
  const d = x.depois;
  if (x.tabela === 'notas') {
    const nota = (r) => (r ? (r.nao_avaliado ? '-' : fmt('valor', r.valor)) : '');
    return [{ campo: 'Nota', antes: nota(a), depois: nota(d) }];
  }
  if (x.tabela === 'ajustes' && x.operacao === 'INSERT') {
    const l = [{ campo: 'Valor', antes: '', depois: d.valor === null ? '(removido)' : fmt('valor', d.valor) }];
    if (d.justificativa) l.push({ campo: 'Justificativa', antes: '', depois: d.justificativa });
    return l;
  }
  if (x.operacao === 'INSERT') return [{ campo: '(novo registro)', antes: '', depois: resumoRegistro(d) }];
  if (x.operacao === 'DELETE') return [{ campo: '(excluído)', antes: resumoRegistro(a), depois: '' }];
  const mud = Object.keys({ ...a, ...d })
    .filter((k) => !IGNORAR.test(k) && JSON.stringify(a?.[k]) !== JSON.stringify(d?.[k]))
    .map((k) => ({ campo: rotulo(k), antes: fmt(k, a?.[k]), depois: fmt(k, d?.[k]) }));
  return mud.length ? mud : [{ campo: '(sem mudança visível)', antes: '', depois: '' }];
}

function textoAlteracao(x) {
  return alteracoes(x).map((c) => (c.campo.startsWith('(')
    ? `${c.campo} ${c.antes || c.depois}`.trim()
    : `${c.campo}: ${c.antes || '—'} → ${c.depois || '—'}`)).join(' · ');
}

// ============================================================
export default function Auditoria() {
  const toast = useToast();
  const [inicio, setInicio] = useState(() => diasAtras(30));
  const [fim, setFim] = useState(hoje);
  const [usuario, setUsuario] = useState('');
  const [tab, setTab] = useState('');
  const [op, setOp] = useState('');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [exp, setExp] = useState(null); // { feito, total } durante a exportação

  // palavra-chave: aplica meio segundo depois de parar de digitar
  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca.trim()), 500);
    return () => clearTimeout(t);
  }, [busca]);

  const usuarios = useDados(() => tabela('usuarios', (q) => q.select('id, nome, email').order('nome')), []);

  const periodoOk = inicio && fim && inicio <= fim;
  const args = {
    p_inicio: inicio, p_fim: fim,
    p_usuario: usuario || null,
    p_tabelas: tab ? [tab] : null,
    p_operacoes: op ? [op] : null,
    p_busca: buscaAplicada || null,
  };

  const a = useDados(async () => {
    if (!periodoOk) throw new Error('Período inválido: a data inicial deve ser anterior à final.');
    const r = await rpc('auditoria_consultar', { ...args, p_limite: 300 });
    if (r?.ok === false) throw new Error(r.erro);
    return r;
  }, [inicio, fim, usuario, tab, op, buscaAplicada]);

  function limpar() {
    setInicio(diasAtras(30)); setFim(hoje()); setUsuario(''); setTab(''); setOp(''); setBusca(''); setBuscaAplicada('');
  }

  // descrição dos filtros (subtítulo e aba "Filtros" da planilha)
  function filtrosTexto() {
    const u = usuarios.dados?.find((x) => x.id === usuario);
    return [
      ['Período', `${dataCurta(inicio)} a ${dataCurta(fim)}`],
      ['Usuário', usuario === 'sistema' ? 'Sistema (sem usuário)' : u ? `${u.nome} (${u.email})` : 'Todos'],
      ['O que mudou', tab ? nomeTabela(tab) : 'Tudo'],
      ['Operação', op ? OPERACOES[op] : 'Todas'],
      ['Palavra-chave', buscaAplicada || '—'],
    ];
  }

  async function exportar() {
    setExp({ feito: 0, total: null });
    try {
      const r = await rpc('auditoria_consultar', { ...args, p_so_ids: true });
      if (r?.ok === false) throw new Error(r.erro);
      const ids = r.ids || [];
      if (!ids.length) { toast.info('Nenhum registro para exportar com esses filtros.'); return; }
      if (r.total > LIMITE_EXPORTACAO) {
        toast.erro(`São ${r.total.toLocaleString('pt-BR')} registros; o limite por planilha é ${LIMITE_EXPORTACAO.toLocaleString('pt-BR')}. Encurte o período ou use mais filtros.`);
        return;
      }
      setExp({ feito: 0, total: ids.length });
      const linhas = [];
      for (let i = 0; i < ids.length; i += LOTE) {
        const p = await rpc('auditoria_linhas', { p_ids: ids.slice(i, i + LOTE) });
        if (p?.ok === false) throw new Error(p.erro);
        linhas.push(...p.linhas);
        setExp({ feito: Math.min(i + LOTE, ids.length), total: ids.length });
      }
      await montarPlanilha(linhas);
      registrarExportacao('auditoria', 'xlsx', {
        p_inicio: inicio, p_fim: fim, p_usuario: usuario || null, p_tabela: tab || null, p_operacao: op || null,
        p_busca: buscaAplicada || null, registros: linhas.length,
      });
      toast.ok(`Planilha gerada com ${linhas.length.toLocaleString('pt-BR')} registros.`);
    } catch (e) {
      toast.erro('Não foi possível exportar: ' + (e.message || e));
    } finally {
      setExp(null);
    }
  }

  async function montarPlanilha(registros) {
    const wb = await novaPlanilha();
    const filtros = filtrosTexto();
    const geradoEm = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

    const colunas = [
      ['Data/hora', 18], ['Usuário', 24], ['E-mail', 30], ['O que mudou', 20], ['Operação', 11],
      ['Aluno', 28], ['Diário / turma', 40], ['Bimestre', 9], ['Detalhe', 28],
      ['Campo', 18], ['Antes', 22], ['Depois', 22], ['Registro (técnico)', 24], ['Dados (técnico)', 50],
    ];
    const ws = wb.addWorksheet(nomeAba(wb, 'Auditoria'), { views: [{ state: 'frozen', xSplit: 1, ySplit: 3 }] });
    cabecalhoAba(ws, 'Auditoria — Notas Palmares',
      `${filtros.map(([k, v]) => `${k}: ${v}`).join(' · ')} · ${registros.length.toLocaleString('pt-BR')} registros · gerado em ${geradoEm}`,
      colunas.length);
    const cab = ws.getRow(3);
    colunas.forEach(([t, w], i) => { const c = cab.getCell(i + 1); c.value = t; estiloCabecalho(c); ws.getColumn(i + 1).width = w; });
    cab.height = 28;

    // uma linha por campo alterado (planilhas grandes: sem bordas célula a célula, para não pesar)
    const rows = [];
    for (const x of registros) {
      const tecnico = `${x.tabela} #${x.registro_id} (aud. ${x.id})`;
      const bruto = JSON.stringify(x.depois || x.antes || {}).slice(0, 2000);
      for (const c of alteracoes(x)) {
        rows.push([
          dataHoraExcel(x.quando), x.usuario_nome || (x.usuario_email ? '' : 'Sistema'), x.usuario_email || '',
          nomeTabela(x.tabela), OPERACOES[x.operacao] || x.operacao,
          x.aluno || '', x.diario || '', x.bimestre ? `${x.bimestre}º` : '', x.detalhe || '',
          c.campo, c.antes, c.depois, tecnico, bruto,
        ]);
      }
    }
    ws.addRows(rows);
    ws.getColumn(1).numFmt = 'dd/mm/yyyy hh:mm:ss';
    ws.getColumn(8).alignment = { horizontal: 'center' };
    for (let r = 4; r < 4 + rows.length; r++) ws.getCell(r, 1).numFmt = 'dd/mm/yyyy hh:mm:ss';
    if (rows.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: colunas.length } };

    const wf = wb.addWorksheet(nomeAba(wb, 'Filtros'));
    cabecalhoAba(wf, 'Filtros usados', `Gerado em ${geradoEm}`, 2);
    wf.getColumn(1).width = 18; wf.getColumn(2).width = 60;
    wf.addRows([...filtros, ['Registros', registros.length], ['Linhas', rows.length],
      ['Observação', 'Cada linha da aba Auditoria é um campo alterado; um registro pode ocupar mais de uma linha.']]);
    for (let r = 3; r <= wf.rowCount; r++) wf.getCell(r, 1).font = { bold: true };

    await baixarPlanilha(wb, `Auditoria Notas Palmares ${inicio} a ${fim}`);
  }

  const total = a.dados?.total ?? 0;
  const linhas = a.dados?.linhas || [];

  return (
    <div>
      <div className="filtros">
        <label className="check">De <input type="date" value={inicio} max={fim || undefined} onChange={(e) => setInicio(e.target.value)} /></label>
        <label className="check">até <input type="date" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} /></label>
        <select value={usuario} onChange={(e) => setUsuario(e.target.value)} title="Usuário">
          <option value="">Todos os usuários</option>
          <option value="sistema">Sistema (sem usuário)</option>
          {(usuarios.dados || []).map((u) => <option key={u.id} value={u.id}>{u.nome || u.email}</option>)}
        </select>
        <select value={tab} onChange={(e) => setTab(e.target.value)} title="O que mudou">
          <option value="">Tudo o que mudou</option>
          {TABELAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <select value={op} onChange={(e) => setOp(e.target.value)} title="Operação">
          <option value="">Todas as operações</option>
          {Object.entries(OPERACOES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <input type="search" placeholder="Palavra-chave (aluno, professor, matéria, avaliação, valor…)" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn pequeno" onClick={limpar}>Limpar</button>
        <span style={{ flex: 1 }} />
        <button className="btn primario" onClick={exportar} disabled={!!exp || !periodoOk || !total}>
          <FileSpreadsheet size={15} style={{ verticalAlign: '-3px' }} />{' '}
          {exp ? (exp.total ? `Exportando… ${exp.feito.toLocaleString('pt-BR')} de ${exp.total.toLocaleString('pt-BR')}` : 'Preparando…') : 'Exportar planilha'}
        </button>
      </div>
      <p className="ajuda">
        {a.carregando && !a.dados ? 'Procurando…' : `${total.toLocaleString('pt-BR')} registro${total === 1 ? '' : 's'} encontrado${total === 1 ? '' : 's'}`}
        {total > 300 ? ' · a tela mostra os 300 mais recentes; a planilha leva todos' : ''}
        {total > LIMITE_EXPORTACAO ? ` · acima de ${LIMITE_EXPORTACAO.toLocaleString('pt-BR')}, encurte o período para exportar` : ''}
      </p>
      {a.carregando && !a.dados ? <Carregando /> : a.erro ? <Erro msg={a.erro} /> : (
        <table className="tabela auditoria">
          <thead><tr><th>Quando</th><th>Usuário</th><th>O que mudou</th><th>Operação</th><th>Aluno</th><th>Diário / turma</th><th className="num">Bim.</th><th>Detalhe</th><th>Alteração</th></tr></thead>
          <tbody>
            {linhas.map((x) => {
              const alt = textoAlteracao(x);
              return (
                <tr key={x.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dataHoraBR(x.quando)}</td>
                  <td title={x.usuario_email || ''}>{x.usuario_nome || x.usuario_email || <span className="cinza">Sistema</span>}</td>
                  <td>{nomeTabela(x.tabela)}</td>
                  <td>{OPERACOES[x.operacao] || x.operacao}</td>
                  <td>{x.aluno || ''}</td>
                  <td><small>{x.diario || ''}</small></td>
                  <td className="num">{x.bimestre ? `${x.bimestre}º` : ''}</td>
                  <td><small>{x.detalhe || ''}</small></td>
                  <td title={`${alt}\n\n${x.tabela} #${x.registro_id} (aud. ${x.id})`}><code>{alt.length > 180 ? alt.slice(0, 180) + '…' : alt}</code></td>
                </tr>
              );
            })}
            {!linhas.length && <tr><td colSpan={9} className="vazio">Nenhuma alteração encontrada com esses filtros.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}
